import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { MAX_SHARED_CHARS } from '../js/rich-format.js';
import { MIGRATION_SQL } from '../server/db.mjs';
import { startServer } from './helpers.mjs';

function rawRequest(port, target) {
    return new Promise((resolve, reject) => {
        const socket = net.connect(port, '127.0.0.1', () => {
            socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
        });
        let data = '';
        socket.on('data', (chunk) => (data += chunk));
        socket.on('end', () => resolve(data));
        socket.on('error', reject);
    });
}

test('malformed addresses get an answer and do not stop the server', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    for (const target of ['//', '///x', 'http://', '/%', '/share/%', '/api/avatars/%E0', '*']) {
        assert.match(await rawRequest(server.port, target), /^HTTP\/1\.1 4\d\d/, target);
    }
    assert.equal((await fetch(`${server.base}/api/health`)).status, 200);
});

test('hidden and unknown files are never served', async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notepad-'));
    await fs.mkdir(path.join(dir, 'dist', '.git'), { recursive: true });
    await fs.writeFile(path.join(dir, 'dist', 'index.html'), 'home');
    await fs.writeFile(path.join(dir, 'dist', '.env.local'), 'SECRET');
    await fs.writeFile(path.join(dir, 'dist', '.git', 'a.json'), 'SECRET');
    await fs.writeFile(path.join(dir, 'secret.json'), 'SECRET');
    const server = await startServer({ staticDir: path.join(dir, 'dist') });
    t.after(async () => {
        await server.close();
        await fs.rm(dir, { recursive: true });
    });
    assert.match(await rawRequest(server.port, '/'), /home/);
    for (const target of ['/.env.local', '/%2eenv.local', '/.git/a.json', '/../secret.json', '/..%2fsecret.json', '/%2e%2e%2fsecret.json', '/..%5csecret.json']) {
        const reply = await rawRequest(server.port, target);
        assert.match(reply, / 404 /, target);
        assert.doesNotMatch(reply, /SECRET/, target);
    }
});

test('private routes need a signed-in user', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    for (const route of ['/api/ai/assist', '/api/notes/sync', '/api/todos/sync', '/api/library/sync', '/api/notes/share', '/api/profile/avatar']) {
        assert.equal((await server.post(route, {}, null)).status, 401, route);
    }
    assert.equal((await fetch(`${server.base}/api/account`, { method: 'DELETE' })).status, 401);
});

test('the assistant is rate limited per user', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    const ask = (user) => server.post('/api/ai/assist', { mode: 'summarize', text: 'Hello there.' }, user);
    for (let i = 0; i < 10; i += 1) assert.equal((await ask('u1')).status, 200);
    const blocked = await ask('u1');
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await ask('u2')).status, 200);
    assert.equal((await server.post('/api/ai/assist', { mode: 'nope', text: 'x' }, 'u2')).status, 400);
});

test('trashing a note ends its share link, and shared text cannot run as code', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    const note = { id: 'n', title: 'T', content: 'c', createdAt: 1, updatedAt: 1 };
    await server.post('/api/notes/sync', { notes: [note] });
    const shared = await server.post('/api/notes/share', { noteId: 'n', title: '<b>T', content: '<script>alert(1)</script>' });
    const page = await fetch(server.base + shared.body.shareUrl);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);

    await server.post('/api/notes/sync', { notes: [{ ...note, updatedAt: 2, deletedAt: 2 }] });
    assert.equal((await fetch(server.base + shared.body.shareUrl)).status, 404);
    await server.post('/api/notes/sync', { notes: [{ ...note, updatedAt: 3 }] });
    assert.equal((await fetch(server.base + shared.body.shareUrl)).status, 404, 'restoring does not reopen the link');
});

test('bad input is refused with a clear status', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    assert.equal((await server.post('/api/notes/sync', '{nope')).status, 400);
    assert.equal((await server.post('/api/notes/sync', 'null')).status, 400);
    assert.equal((await server.post('/api/notes/sync', {})).status, 400);
    assert.equal((await server.post('/api/profile/avatar', 'x'.repeat(1024 * 1024 + 1))).status, 413);
});

test('deleting an account removes everything that belongs to it', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    await server.db.query(`INSERT INTO neon_auth."user" VALUES ('u1')`);
    await server.post('/api/notes/sync', { notes: [{ id: 'n', title: 'T', content: 'c' }] });
    await server.post('/api/library/sync', { items: [{ kind: 'tag', id: 'a', name: 'A' }] });
    const res = await fetch(`${server.base}/api/account`, { method: 'DELETE', headers: { authorization: 'Bearer u1' } });
    assert.deepEqual(await res.json(), { deleted: true });
    for (const table of ['notes', 'user_library']) {
        assert.equal((await server.db.query(`SELECT 1 FROM ${table}`)).rows.length, 0, table);
    }
});

test('the app page allows text styles in notes but no inline scripts', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    const policy = (await fetch(server.base + '/')).headers.get('content-security-policy');
    assert.match(policy, /style-src-attr 'unsafe-inline'/);
    assert.match(policy, /script-src 'self';/);
});

test('a share link that does not work shows a readable page', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    for (const [link, status] of [['/share/nothing-here', 404], ['/share/', 404], ['/share/%', 400]]) {
        const page = await fetch(server.base + link);
        assert.equal(page.status, status, link);
        assert.match(page.headers.get('content-type'), /text\/html/);
        assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
        assert.match(await page.text(), /This note is not shared any more/);
    }
    let last;
    for (let i = 0; i < 60; i += 1) last = await fetch(`${server.base}/share/x`);
    assert.equal(last.status, 429);
    assert.match(await last.text(), /Too many requests/);
    assert.equal((await fetch(server.base + '/api/health')).status, 200, 'the rest of the app keeps working');
});

test('a note that is too long cannot be shared', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    const share = (length) => server.post('/api/notes/share', { noteId: 'n', title: 'T', content: 'অ'.repeat(length) });
    await server.post('/api/notes/sync', { notes: [{ id: 'n', title: 'T', content: 'c' }] });
    assert.equal((await share(MAX_SHARED_CHARS)).status, 200);
    assert.equal((await share(MAX_SHARED_CHARS + 1)).status, 413);
});

test('details of a server problem never reach the visitor', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const fail = async () => {
        throw new Error('SECRET at postgresql://user:pw@host');
    };
    const server = await startServer({ pool: { query: fail, connect: fail } });
    t.after(() => server.close());
    const replies = [
        await fetch(`${server.base}/api/health`),
        await fetch(`${server.base}/share/abc`),
        await fetch(`${server.base}/api/notes/sync`, {
            method: 'POST',
            headers: { authorization: 'Bearer u1' },
            body: '{"notes":[]}',
        }),
    ];
    for (const reply of replies) {
        assert.equal(reply.status, 500);
        assert.doesNotMatch(await reply.text(), /SECRET|postgresql|\.mjs/);
    }
    assert.equal(log.mock.callCount(), 3, 'the server log has them');
});

test('files are sent compressed, and not again while they are unchanged', async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notepad-'));
    await fs.writeFile(path.join(dir, 'index.html'), 'as is');
    await fs.writeFile(path.join(dir, 'index.html.gz'), zlib.gzipSync('from gzip'));
    await fs.writeFile(path.join(dir, 'index.html.br'), zlib.brotliCompressSync('from brotli'));
    await fs.writeFile(path.join(dir, 'app.js'), 'no compressed copy');
    const server = await startServer({ staticDir: dir });
    t.after(async () => {
        await server.close();
        await fs.rm(dir, { recursive: true });
    });
    const get = (file, headers) => fetch(server.base + file, { headers });
    for (const [encoding, text] of [['gzip, br', 'from brotli'], ['gzip', 'from gzip'], ['identity', 'as is']]) {
        const first = await get('/', { 'accept-encoding': encoding });
        assert.equal(await first.text(), text);
        assert.equal(first.headers.get('vary'), 'Accept-Encoding');
        const etag = first.headers.get('etag');
        assert.equal((await get('/', { 'accept-encoding': encoding, 'if-none-match': `W/${etag}` })).status, 304);
        assert.equal((await get('/', { 'accept-encoding': encoding, 'if-none-match': '"other"' })).status, 200);
    }
    assert.equal(await (await get('/app.js', { 'accept-encoding': 'br' })).text(), 'no compressed copy');
    assert.equal((await get('/index.html.br')).status, 404);

    const reply = await server.post('/api/notes/sync', { notes: [{ id: 'n', title: 'T', content: 'x'.repeat(9000) }] });
    assert.equal(reply.headers.get('content-encoding'), 'gzip');
    assert.equal(reply.body.notes[0].content.length, 9000);
});

test('starting on a database of the first version keeps every row, also the second time', async () => {
    const db = new PGlite();
    await db.exec(`
        CREATE TABLE public.notes (
            id text NOT NULL, user_id text NOT NULL, title text NOT NULL DEFAULT 'Untitled Note',
            content text NOT NULL DEFAULT '', created_at bigint NOT NULL, updated_at bigint NOT NULL,
            deleted_at bigint, PRIMARY KEY (user_id, id)
        );
        INSERT INTO public.notes (id, user_id, title, content, created_at, updated_at)
        VALUES ('n', 'u1', 'Old', 'keep me', 1, 2);
    `);
    await db.exec(MIGRATION_SQL);
    await db.exec(MIGRATION_SQL);
    const { rows } = await db.query('SELECT content, pinned, tag, purged FROM public.notes');
    assert.deepEqual(rows, [{ content: 'keep me', pinned: false, tag: '', purged: false }]);
    await db.close();
});
