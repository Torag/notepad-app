import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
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
