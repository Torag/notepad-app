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

/**
 * Run idempotent schema migrations using a direct (non-pooled) connection.
 * @param {string} unpooledConnectionString
 */
export async function runMigrations(unpooledConnectionString) {
    const client = new Client({ connectionString: unpooledConnectionString });
    await client.connect();
    try {
        await client.query(`
            CREATE TABLE IF NOT EXISTS public.notes (
                id text NOT NULL,
                user_id text NOT NULL,
                title text NOT NULL DEFAULT 'Untitled Note',
                content text NOT NULL DEFAULT '',
                created_at bigint NOT NULL,
                updated_at bigint NOT NULL,
                deleted_at bigint,
                PRIMARY KEY (user_id, id)
            );
            CREATE INDEX IF NOT EXISTS idx_notes_user_updated
                ON public.notes (user_id, updated_at DESC);
            CREATE TABLE IF NOT EXISTS public.user_avatars (
                user_id text PRIMARY KEY,
                content_type text NOT NULL,
                data bytea NOT NULL,
                updated_at bigint NOT NULL
            );
        `);
    } finally {
        await client.end();
    }
}

function mapDbRow(row) {
    return {
        id: String(row.id),
        title: String(row.title ?? 'Untitled Note'),
        content: String(row.content ?? ''),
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
        `SELECT id, title, content, created_at, updated_at, deleted_at
         FROM public.notes
         WHERE user_id = $1
         ORDER BY updated_at DESC`,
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
 */
export async function syncUserNotes(pool, userId, incomingNotes) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        for (const item of incomingNotes) {
            if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
            const id = item.id.slice(0, 128);
            const title = typeof item.title === 'string' ? item.title.slice(0, 200) : 'Untitled Note';
            const content = typeof item.content === 'string' ? item.content : '';
            const createdAt = Number.isFinite(Number(item.createdAt)) ? Math.trunc(Number(item.createdAt)) : Date.now();
            const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Math.trunc(Number(item.updatedAt)) : Date.now();
            const deletedAt =
                item.deletedAt !== null && item.deletedAt !== undefined && Number.isFinite(Number(item.deletedAt))
                    ? Math.trunc(Number(item.deletedAt))
                    : null;

            // Never insert a brand-new blank "Untitled Note" placeholder into Postgres;
            // only update if that ID already exists (e.g., user cleared an existing note).
            if (!deletedAt && title === 'Untitled Note' && content === '') {
                await client.query(
                    `UPDATE public.notes
                     SET title = $3,
                         content = $4,
                         updated_at = $5,
                         deleted_at = $6
                     WHERE user_id = $1 AND id = $2 AND updated_at < $5`,
                    [userId, id, title, content, updatedAt, deletedAt]
                );
                continue;
            }

            await client.query(
                `INSERT INTO public.notes (id, user_id, title, content, created_at, updated_at, deleted_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (user_id, id) DO UPDATE
                 SET title = EXCLUDED.title,
                     content = EXCLUDED.content,
                     updated_at = EXCLUDED.updated_at,
                     deleted_at = EXCLUDED.deleted_at
                 WHERE public.notes.updated_at < EXCLUDED.updated_at`,
                [id, userId, title, content, createdAt, updatedAt, deletedAt]
            );
        }

        const { rows } = await client.query(
            `SELECT id, title, content, created_at, updated_at, deleted_at
             FROM public.notes
             WHERE user_id = $1
             ORDER BY updated_at DESC`,
            [userId]
        );

        await client.query('COMMIT');
        return rows.map(mapDbRow);
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

/**
 * Permanently delete a user's notes and Neon Auth user record (cascading sessions & OAuth accounts).
 * @param {pg.Pool} pool
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
export async function deleteUserAccount(pool, userId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM public.notes WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM public.user_avatars WHERE user_id = $1', [userId]);
        const result = await client.query('DELETE FROM neon_auth."user" WHERE id = $1 RETURNING id', [userId]);
        await client.query('COMMIT');
        return result.rowCount > 0;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

/**
 * Save or replace a user's avatar image in Postgres.
 * @param {pg.Pool} pool
 * @param {string} userId
 * @param {string} contentType
 * @param {Buffer} data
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
 * @param {pg.Pool} pool
 * @param {string} userId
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
 * @param {pg.Pool} pool
 * @param {string} userId
 */
export async function deleteUserAvatar(pool, userId) {
    await pool.query('DELETE FROM public.user_avatars WHERE user_id = $1', [userId]);
}
