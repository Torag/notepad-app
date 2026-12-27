import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getAppEnv } from '../server/env.mjs';
import { SECURITY_HEADERS } from '../server/security-headers.mjs';
import { startServer } from './helpers.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

/** Before Vercel calls a function, it reads the whole request and offers the parsed JSON as req.body. */
const asVercelFunction = (handler) => async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    Object.defineProperty(req, 'body', { get: () => JSON.parse(Buffer.concat(chunks).toString() || '{}') });
    return handler(req, res);
};

/** Import a file that reads its settings when it loads. */
async function importWithSettings(file, settings) {
    const before = { ...process.env };
    Object.assign(process.env, settings);
    try {
        return await import(`../${file}`);
    } finally {
        process.env = before;
    }
}

test('a request that Vercel has already read is understood', async (t) => {
    const server = await startServer({ wrap: asVercelFunction });
    t.after(() => server.close());
    const note = { id: 'n', title: 'T', content: 'ওয়াও 👋', createdAt: 1, updatedAt: 1 };
    const synced = await server.post('/api/notes/sync', { notes: [note] });
    assert.equal(synced.status, 200);
    assert.equal(synced.body.notes[0].content, note.content);

    const shared = await server.post('/api/notes/share', { noteId: 'n', title: 'T', content: note.content });
    assert.match(await (await fetch(server.base + shared.body.shareUrl)).text(), /ওয়াও 👋/);

    const broken = await server.post('/api/notes/sync', '{oops');
    assert.equal(broken.status, 400);
    assert.deepEqual(broken.body, { error: 'Invalid JSON body' });
    assert.equal((await server.post('/api/ai/assist', { text: 'x'.repeat(1024 * 1024) })).status, 413);
});

test('the function answers the API and shared notes, and leaves files to Vercel', async (t) => {
    const server = await startServer({ staticDir: undefined, wrap: asVercelFunction });
    t.after(() => server.close());
    assert.equal((await fetch(`${server.base}/api/health`)).status, 200);
    assert.match((await fetch(`${server.base}/share/x`)).headers.get('content-type'), /text\/html/);
    for (const target of ['/', '/api', '/server/app.mjs']) {
        assert.equal((await fetch(server.base + target)).status, 404, target);
    }
});

test('files on Vercel get the same security headers as from the own server', async (t) => {
    const server = await startServer();
    t.after(() => server.close());
    const config = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8'));
    const own = (await fetch(server.base + '/')).headers;
    const [{ headers }] = config.headers;
    assert.deepEqual(Object.fromEntries(headers.map(({ key, value }) => [key, value])), SECURITY_HEADERS);
    for (const { key, value } of headers) assert.equal(own.get(key), value, key);
    for (const file of Object.keys(config.functions)) assert.ok(fs.existsSync(path.join(ROOT_DIR, file)), file);
});

test('the two settings from Neon are enough, and missing ones are named', async () => {
    const settings = { DATABASE_URL: 'postgres://user:pw@localhost/db', NEON_AUTH_BASE_URL: 'https://auth.example/db/' };
    assert.equal(getAppEnv(settings).authJwksUrl, 'https://auth.example/db/.well-known/jwks.json');
    assert.throws(() => getAppEnv({ PORT: '1' }), /Missing settings: DATABASE_URL, NEON_AUTH_BASE_URL/);
    assert.throws(() => getAppEnv({ ...settings, DATABASE_URL: '' }), /Missing settings: DATABASE_URL\./);
    assert.equal(typeof (await importWithSettings('api/index.mjs', settings)).default, 'function');
});
