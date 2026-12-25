import crypto from 'node:crypto';
import pg from 'pg';

const { Pool, Client } = pg;

/**
 * Create a module-scoped pooled pg client for runtime app queries.
 * @param {string} connectionString
 */
export function createDbPool(connectionString) {
    const pool = new Pool({
        connectionString,
        max: 5,
        idleTimeoutMillis: 30000,
    });
    pool.on('error', (err) => {
        console.error('Unexpected Postgres pool error:', err.message);
    });
    return pool;
}

export const MIGRATION_SQL = `
    CREATE TABLE IF NOT EXISTS public.notes (
        id text NOT NULL,
        user_id text NOT NULL,
        title text NOT NULL DEFAULT 'Untitled Note',
        content text NOT NULL DEFAULT '',
        pinned boolean NOT NULL DEFAULT false,
        tag text NOT NULL DEFAULT '',
        created_at bigint NOT NULL,
        updated_at bigint NOT NULL,
        deleted_at bigint,
        purged boolean NOT NULL DEFAULT false,
        PRIMARY KEY (user_id, id)
    );
    ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
    ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS tag text NOT NULL DEFAULT '';
    ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS purged boolean NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS idx_notes_user_updated
        ON public.notes (user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS public.user_avatars (
        user_id text PRIMARY KEY,
        content_type text NOT NULL,
        data bytea NOT NULL,
        updated_at bigint NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public.todos (
        id text NOT NULL,
        user_id text NOT NULL,
        text text NOT NULL,
        completed boolean NOT NULL DEFAULT false,
        due_at bigint,
        notified_at bigint,
        created_at bigint NOT NULL,
        updated_at bigint NOT NULL,
        deleted_at bigint,
        PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_todos_user_updated
        ON public.todos (user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS public.shared_notes (
        share_id text PRIMARY KEY,
        user_id text NOT NULL,
        note_id text NOT NULL,
        title text NOT NULL DEFAULT 'Untitled Note',
        content text NOT NULL DEFAULT '',
        updated_at bigint NOT NULL,
        UNIQUE (user_id, note_id)
    );

    CREATE TABLE IF NOT EXISTS public.user_library (
        user_id text NOT NULL,
        kind text NOT NULL,
        id text NOT NULL,
        name text NOT NULL,
        color text NOT NULL DEFAULT '',
        content text NOT NULL DEFAULT '',
        created_at bigint NOT NULL,
        updated_at bigint NOT NULL,
        deleted_at bigint,
        PRIMARY KEY (user_id, kind, id)
    );
`;

/**
 * Run idempotent schema migrations using a direct (non-pooled) connection.
 * @param {string} unpooledConnectionString
 */
export async function runMigrations(unpooledConnectionString) {
    const client = new Client({ connectionString: unpooledConnectionString });
    await client.connect();
    try {
        await client.query(MIGRATION_SQL);
    } finally {
        await client.end();
    }
}

/** Clean text for Postgres, which rejects null characters, and limit its length. */
function cleanText(value, maxLength = Infinity, fallback = '') {
    if (typeof value !== 'string') return fallback;
    const text = value.replace(/\u0000/g, '');
    return text.length > maxLength ? text.slice(0, maxLength) : text;
}

/** Accept only timestamps that fit in a JavaScript date, so one bad value cannot block a sync. */
function cleanTimestamp(value, fallback) {
    if (value === null || value === undefined) return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 8.64e15 ? Math.trunc(n) : fallback;
}

function cleanId(value) {
    return cleanText(value, 128).trim();
}

/** Run `work` in one transaction. */
async function inTransaction(pool, work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

function mapDbRow(row) {
    return {
        id: String(row.id),
        title: String(row.title ?? 'Untitled Note'),
        content: String(row.content ?? ''),
        pinned: Boolean(row.pinned),
        tag: String(row.tag ?? ''),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
        deletedAt: row.deleted_at !== null && row.deleted_at !== undefined ? Number(row.deleted_at) : null,
    };
}

/**
 * Fetch all notes (including recent tombstones) scoped to a single user.
 * @param {pg.Pool} pool
 * @param {string} userId
 */
export async function getUserNotes(pool, userId) {
    const { rows } = await pool.query(
        `SELECT id, title, content, pinned, tag, created_at, updated_at, deleted_at
         FROM public.notes
         WHERE user_id = $1 AND purged = false
         ORDER BY pinned DESC, updated_at DESC`,
        [userId]
    );
    return rows.map(mapDbRow);
}

/**
 * Upsert incoming client notes for a user (keeping newer updatedAt on conflicts)
 * and return the full merged list from Postgres.
 * @param {pg.Pool} pool
 * @param {string} userId
 * @param {Array<object>} incomingNotes
 * @param {{ partial?: boolean }} [options] with `partial`, more batches follow and no list is returned
 */
export async function syncUserNotes(pool, userId, incomingNotes, { partial = false } = {}) {
    return inTransaction(pool, async (client) => {
        for (const item of incomingNotes) {
            const id = cleanId(item?.id);
            if (!id) continue;
            const title = cleanText(item.title, 200, 'Untitled Note');
            const content = cleanText(item.content);
            const pinned = Boolean(item.pinned);
            const tag = cleanText(item.tag).trim().slice(0, 32);
            const createdAt = cleanTimestamp(item.createdAt, Date.now());
            const updatedAt = cleanTimestamp(item.updatedAt, Date.now());
            const deletedAt = cleanTimestamp(item.deletedAt, null);

            if (item.purged === true) {
                const purgeTs = Math.max(updatedAt, Date.now());
                await client.query(
                    `INSERT INTO public.notes (id, user_id, title, content, pinned, tag, created_at, updated_at, deleted_at, purged)
                     VALUES ($1, $2, '', '', false, '', $3, $4, $4, true)
                     ON CONFLICT (user_id, id) DO UPDATE
                     SET title = '',
                         content = '',
                         pinned = false,
                         tag = '',
                         updated_at = GREATEST(public.notes.updated_at, EXCLUDED.updated_at),
                         deleted_at = COALESCE(public.notes.deleted_at, EXCLUDED.deleted_at),
                         purged = true`,
                    [id, userId, createdAt, purgeTs]
                );
                await client.query(
                    'DELETE FROM public.shared_notes WHERE user_id = $1 AND note_id = $2',
                    [userId, id]
                );
                continue;
            }

            // Never insert a brand-new blank "Untitled Note" placeholder into Postgres;
            // only update if that ID already exists (e.g., user cleared an existing note).
            if (!deletedAt && !pinned && !tag && title === 'Untitled Note' && content === '') {
                await client.query(
                    `UPDATE public.notes
                     SET title = $3,
                         content = $4,
                         pinned = $5,
                         tag = $6,
                         updated_at = $7,
                         deleted_at = $8
                     WHERE user_id = $1 AND id = $2 AND purged = false AND updated_at < $7`,
                    [userId, id, title, content, pinned, tag, updatedAt, deletedAt]
                );
                continue;
            }

            const written = await client.query(
                `INSERT INTO public.notes (id, user_id, title, content, pinned, tag, created_at, updated_at, deleted_at, purged)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false)
                 ON CONFLICT (user_id, id) DO UPDATE
                 SET title = EXCLUDED.title,
                     content = EXCLUDED.content,
                     pinned = EXCLUDED.pinned,
                     tag = EXCLUDED.tag,
                     updated_at = EXCLUDED.updated_at,
                     deleted_at = EXCLUDED.deleted_at
                 WHERE public.notes.purged = false AND public.notes.updated_at < EXCLUDED.updated_at`,
                [id, userId, title, content, pinned, tag, createdAt, updatedAt, deletedAt]
            );
            if (deletedAt && written.rowCount > 0) {
                // A note in the Trash must not stay public
                await client.query(
                    'DELETE FROM public.shared_notes WHERE user_id = $1 AND note_id = $2',
                    [userId, id]
                );
            }
        }

        if (partial) return { notes: [], purgedIds: [] };

        const { rows } = await client.query(
            `SELECT id, title, content, pinned, tag, created_at, updated_at, deleted_at
             FROM public.notes
             WHERE user_id = $1 AND purged = false
             ORDER BY pinned DESC, updated_at DESC`,
            [userId]
        );

        const purgedRes = await client.query(
            `SELECT id
             FROM public.notes
             WHERE user_id = $1 AND purged = true`,
            [userId]
        );

        return {
            notes: rows.map(mapDbRow),
            purgedIds: purgedRes.rows.map((r) => String(r.id)),
        };
    });
}

/**
 * Permanently delete a user's notes, todos, tags, templates, shared notes, avatar, and Neon Auth user record.
 * @param {pg.Pool} pool
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
export async function deleteUserAccount(pool, userId) {
    return inTransaction(pool, async (client) => {
        for (const table of ['notes', 'todos', 'user_library', 'shared_notes', 'user_avatars']) {
            await client.query(`DELETE FROM public.${table} WHERE user_id = $1`, [userId]);
        }
        const result = await client.query('DELETE FROM neon_auth."user" WHERE id = $1 RETURNING id', [userId]);
        return result.rowCount > 0;
    });
}

/**
 * Save or replace a user's avatar image in Postgres.
 */
export async function saveUserAvatar(pool, userId, contentType, data) {
    const updatedAt = Date.now();
    await pool.query(
        `INSERT INTO public.user_avatars (user_id, content_type, data, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE
         SET content_type = EXCLUDED.content_type,
             data = EXCLUDED.data,
             updated_at = EXCLUDED.updated_at`,
        [userId, contentType, data, updatedAt]
    );
    return updatedAt;
}

/**
 * Fetch a user's avatar image bytes from Postgres.
 */
export async function getUserAvatar(pool, userId) {
    const { rows } = await pool.query(
        `SELECT content_type, data, updated_at
         FROM public.user_avatars
         WHERE user_id = $1`,
        [userId]
    );
    if (!rows[0]) return null;
    return {
        contentType: rows[0].content_type,
        data: rows[0].data,
        updatedAt: Number(rows[0].updated_at),
    };
}

/**
 * Delete a user's stored avatar image from Postgres.
 */
export async function deleteUserAvatar(pool, userId) {
    await pool.query('DELETE FROM public.user_avatars WHERE user_id = $1', [userId]);
}

function mapTodoRow(row) {
    return {
        id: String(row.id),
        text: String(row.text ?? ''),
        completed: Boolean(row.completed),
        dueAt: row.due_at !== null && row.due_at !== undefined ? Number(row.due_at) : null,
        notifiedAt: row.notified_at !== null && row.notified_at !== undefined ? Number(row.notified_at) : null,
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
        deletedAt: row.deleted_at !== null && row.deleted_at !== undefined ? Number(row.deleted_at) : null,
    };
}

/**
 * Fetch all todos (including recent tombstones) scoped to a user.
 */
export async function getUserTodos(pool, userId) {
    const { rows } = await pool.query(
        `SELECT id, text, completed, due_at, notified_at, created_at, updated_at, deleted_at
         FROM public.todos
         WHERE user_id = $1
         ORDER BY completed ASC, COALESCE(due_at, 9223372036854775807) ASC, updated_at DESC`,
        [userId]
    );
    return rows.map(mapTodoRow);
}

/**
 * Upsert incoming client todos for a user (keeping newer updatedAt on conflicts)
 * and return the full merged list from Postgres.
 */
export async function syncUserTodos(pool, userId, incomingTodos, { partial = false } = {}) {
    return inTransaction(pool, async (client) => {
        for (const item of incomingTodos) {
            const id = cleanId(item?.id);
            const text = cleanText(item?.text).trim().slice(0, 300);
            if (!id || !text) continue;

            const completed = Boolean(item.completed);
            const dueAt = cleanTimestamp(item.dueAt, null);
            const notifiedAt = cleanTimestamp(item.notifiedAt, null);
            const createdAt = cleanTimestamp(item.createdAt, Date.now());
            const updatedAt = cleanTimestamp(item.updatedAt, Date.now());
            const deletedAt = cleanTimestamp(item.deletedAt, null);

            await client.query(
                `INSERT INTO public.todos (id, user_id, text, completed, due_at, notified_at, created_at, updated_at, deleted_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT (user_id, id) DO UPDATE
                 SET text = EXCLUDED.text,
                     completed = EXCLUDED.completed,
                     due_at = EXCLUDED.due_at,
                     notified_at = EXCLUDED.notified_at,
                     updated_at = EXCLUDED.updated_at,
                     deleted_at = EXCLUDED.deleted_at
                 WHERE public.todos.updated_at < EXCLUDED.updated_at`,
                [id, userId, text, completed, dueAt, notifiedAt, createdAt, updatedAt, deletedAt]
            );
        }

        if (partial) return [];

        const { rows } = await client.query(
            `SELECT id, text, completed, due_at, notified_at, created_at, updated_at, deleted_at
             FROM public.todos
             WHERE user_id = $1
             ORDER BY completed ASC, COALESCE(due_at, 9223372036854775807) ASC, updated_at DESC`,
            [userId]
        );

        return rows.map(mapTodoRow);
    });
}

const LIBRARY_KINDS = new Set(['tag', 'template']);

/**
 * Upsert a user's tags and templates (keeping newer updatedAt on conflicts) and return all of them.
 */
export async function syncUserLibrary(pool, userId, incomingItems, { partial = false } = {}) {
    return inTransaction(pool, async (client) => {
        for (const item of incomingItems) {
            const id = cleanId(item?.id);
            const name = cleanText(item?.name).trim().slice(0, 60);
            if (!id || !name || !LIBRARY_KINDS.has(item.kind)) continue;

            await client.query(
                `INSERT INTO public.user_library (user_id, kind, id, name, color, content, created_at, updated_at, deleted_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT (user_id, kind, id) DO UPDATE
                 SET name = EXCLUDED.name,
                     color = EXCLUDED.color,
                     content = EXCLUDED.content,
                     updated_at = EXCLUDED.updated_at,
                     deleted_at = EXCLUDED.deleted_at
                 WHERE public.user_library.updated_at < EXCLUDED.updated_at`,
                [
                    userId,
                    item.kind,
                    id,
                    name,
                    cleanText(item.color, 16),
                    cleanText(item.content),
                    cleanTimestamp(item.createdAt, Date.now()),
                    cleanTimestamp(item.updatedAt, Date.now()),
                    cleanTimestamp(item.deletedAt, null),
                ]
            );
        }

        if (partial) return [];

        const { rows } = await client.query(
            `SELECT kind, id, name, color, content, created_at, updated_at, deleted_at
             FROM public.user_library
             WHERE user_id = $1
             ORDER BY created_at ASC, id ASC`,
            [userId]
        );
        return rows.map((row) => ({
            kind: row.kind,
            id: row.id,
            name: row.name,
            color: row.color,
            content: row.content,
            createdAt: Number(row.created_at),
            updatedAt: Number(row.updated_at),
            deletedAt: row.deleted_at === null ? null : Number(row.deleted_at),
        }));
    });
}

/**
 * Create or update a public read-only share snapshot for a user's note.
 */
export async function shareUserNote(pool, userId, { noteId, title, content }) {
    const shareId = crypto.randomBytes(9).toString('base64url');
    const updatedAt = Date.now();
    const { rows } = await pool.query(
        `INSERT INTO public.shared_notes (share_id, user_id, note_id, title, content, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, note_id) DO UPDATE
         SET title = EXCLUDED.title,
             content = EXCLUDED.content,
             updated_at = EXCLUDED.updated_at
         RETURNING share_id, title, updated_at`,
        [shareId, userId, cleanId(noteId), cleanText(title, 200) || 'Untitled Note', cleanText(content), updatedAt]
    );
    return {
        shareId: rows[0].share_id,
        title: rows[0].title,
        updatedAt: Number(rows[0].updated_at),
    };
}

/**
 * Revoke a shared note link owned by the user.
 */
export async function unshareUserNote(pool, userId, noteId) {
    const res = await pool.query(
        'DELETE FROM public.shared_notes WHERE user_id = $1 AND note_id = $2',
        [userId, noteId]
    );
    return res.rowCount > 0;
}

/**
 * Retrieve a shared note snapshot for public read-only viewing.
 */
export async function getSharedNote(pool, shareId) {
    const { rows } = await pool.query(
        `SELECT s.share_id, s.title, s.content, s.updated_at
         FROM public.shared_notes s
         WHERE share_id = $1
           AND NOT EXISTS (
               SELECT 1 FROM public.notes n
               WHERE n.user_id = s.user_id
                 AND n.id = s.note_id
                 AND (n.deleted_at IS NOT NULL OR n.purged)
           )`,
        [cleanText(shareId, 64)]
    );
    if (!rows[0]) return null;
    return {
        shareId: rows[0].share_id,
        title: rows[0].title,
        content: rows[0].content,
        updatedAt: Number(rows[0].updated_at),
    };
}
