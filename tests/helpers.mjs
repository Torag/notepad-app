import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { MIGRATION_SQL } from '../server/db.mjs';
import { createAppServer, createRequestHandler } from '../server/app.mjs';
import { createNotesStore } from '../js/notes-store.js';
import { createTodosStore } from '../js/todos-store.js';
import { createTagsStore } from '../js/tags-store.js';
import { createTemplatesStore } from '../js/templates-store.js';
import { createNeonSyncManager } from '../js/neon-sync.js';

// Devices replace the global fetch, so keep the original
const realFetch = globalThis.fetch;

/**
 * Start the real server on a free port with an in-memory Postgres. The bearer token is the user id.
 * With `wrap`, a host's own code runs around the request handler.
 */
export async function startServer({ wrap, ...options } = {}) {
    // PGlite would take the stand-in window for a real browser
    delete globalThis.window;
    const db = new PGlite();
    await db.exec(MIGRATION_SQL);
    await db.exec('CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);');
    const query = async (sql, params) => {
        const res = await db.query(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows || res.rows.length };
    };
    const params = {
        pool: { query, connect: async () => ({ query, release() {} }) },
        authBaseUrl: 'https://auth.example/db',
        jwksUrl: 'https://auth.example/jwks',
        staticDir: import.meta.dirname,
        verifyToken: async (token) => ({ sub: token }),
        ...options,
    };
    const server = wrap ? http.createServer(wrap(createRequestHandler(params))) : createAppServer(params);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    return {
        db,
        base,
        port: server.address().port,
        post: async (path, body, user = 'u1') => {
            const res = await realFetch(base + path, {
                method: 'POST',
                headers: user ? { authorization: `Bearer ${user}` } : {},
                body: typeof body === 'string' ? body : JSON.stringify(body),
            });
            return { status: res.status, headers: res.headers, body: await res.json() };
        },
        close: async () => {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
            await db.close();
        },
    };
}

/** A stand-in for one browser's localStorage. */
export function createBrowser({ quota = Infinity } = {}) {
    const data = new Map();
    return {
        data,
        quota,
        localStorage: {
            getItem: (k) => data.get(k) ?? null,
            setItem(k, v) {
                if (String(v).length > quota) throw new Error('QuotaExceededError');
                data.set(k, String(v));
            },
            removeItem: (k) => data.delete(k),
        },
    };
}

/** Point the app's storage helpers at this browser. */
export function use(browser) {
    globalThis.window = { localStorage: browser.localStorage, location: { origin: 'https://app.example' } };
}

export function openTab(browser) {
    use(browser);
    return {
        notes: createNotesStore(),
        todos: createTodosStore(),
        tags: createTagsStore(),
        templates: createTemplatesStore(),
    };
}

/** One signed-in device talking to the test server. Run its actions one device at a time. */
export async function createDevice(server, user, { browser = createBrowser(), signIn = true } = {}) {
    const tab = openTab(browser);
    const device = {
        ...tab,
        browser,
        user,
        offline: false,
        askedToDiscard: [],
        allowDiscard: true,
        requests: [],
        updates: 0,
        status: null,
    };
    device.wake = () => {
        use(browser);
        globalThis.fetch = async (url, init) => {
            if (device.offline) throw new TypeError('Failed to fetch');
            device.requests.push({ url, body: init?.body ? JSON.parse(init.body) : null });
            const reply = await device.onRequest?.(url);
            return reply || realFetch(server.base + url, init);
        };
    };
    device.wake();
    device.sync = createNeonSyncManager({
        store: tab.notes,
        todosStore: tab.todos,
        tagsStore: tab.tags,
        templatesStore: tab.templates,
        onNotesUpdated: () => {
            device.updates += 1;
        },
        confirmDiscard: (reason) => {
            device.askedToDiscard.push(reason);
            return device.allowDiscard;
        },
        beforeMerge: () => device.beforeMerge?.(),
        onStatusChange: (status) => {
            device.status = status;
        },
        createClient: () => ({
            getSession: async () => {
                if (device.offline) throw new TypeError('Failed to fetch');
                return { data: device.user ? { user: { id: device.user } } : null };
            },
            token: async () => ({ data: { token: device.user } }),
            signOut: async () => {
                device.user = null;
                return {};
            },
        }),
    });
    device.run = async () => {
        device.wake();
        return device.sync.syncNow();
    };
    if (signIn) await device.sync.restoreSession();
    return device;
}

export const contents = (notes) => notes.getNotes().map((n) => n.content).sort();
