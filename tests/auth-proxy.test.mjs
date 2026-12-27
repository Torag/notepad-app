import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { startServer } from './helpers.mjs';

const CHALLENGE = '__Secure-neon-auth.session_challenge=a%2Bb.c%3D';

/** A stand-in for Neon Auth that remembers what it was asked. */
async function startAuthService(t, reply = (res) => res.end('{}')) {
    const requests = [];
    const service = http.createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        requests.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() });
        res.setHeader('Content-Type', 'application/json');
        reply(res);
    });
    await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
    t.after(() => {
        service.closeAllConnections();
        service.close();
    });
    return { requests, authBaseUrl: `http://127.0.0.1:${service.address().port}/db/auth` };
}

async function start(t, { reply, ...options } = {}) {
    const service = await startAuthService(t, reply);
    const server = await startServer({ authBaseUrl: service.authBaseUrl, ...options });
    t.after(() => server.close());
    const call = (name, { headers, ...init } = {}) =>
        fetch(`${server.base}/api/auth/${name}`, { ...init, headers: { origin: server.base, ...headers } });
    return { ...service, server, call };
}

test('login cookies become cookies of the app itself', async (t) => {
    const { call, requests, server } = await start(t, {
        reply: (res) => {
            res.setHeader('Set-Cookie', [
                '__Secure-neon-auth.session_token=x%2By.z%3D; Max-Age=600; Domain=neon.tech; Path=/; HttpOnly; Secure; SameSite=None; Partitioned',
                '__Secure-neon-auth.other=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; Secure; SameSite=None',
            ]);
            // Neon may compress its replies
            res.setHeader('Content-Encoding', 'gzip');
            res.end(zlib.gzipSync('{"user":{"id":"u1"}}'));
        },
    });
    const res = await call('sign-in/email', {
        method: 'POST',
        headers: { cookie: `theme=dark; ${CHALLENGE}`, 'x-forwarded-host': 'evil.example' },
        body: '{"email":"a@b.c","password":"pässword"}',
    });
    assert.deepEqual(res.headers.getSetCookie(), [
        '__Secure-neon-auth.session_token=x%2By.z%3D; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax',
        '__Secure-neon-auth.other=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; Secure; SameSite=Lax',
    ]);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { user: { id: 'u1' } });

    const [asked] = requests;
    assert.equal(asked.url, '/db/auth/sign-in/email');
    assert.equal(asked.headers.origin, server.base);
    assert.equal(asked.headers.cookie, CHALLENGE);
    assert.equal(asked.headers['x-forwarded-host'], undefined);
    assert.deepEqual(JSON.parse(asked.body), { email: 'a@b.c', password: 'pässword' });
});

test('the code from Google or GitHub reaches the sign-in service', async (t) => {
    const { requests, server } = await start(t, { trustProxy: true });
    await fetch(`${server.base}/api/auth/get-session?neon_auth_session_verifier=abc`, {
        headers: { cookie: CHALLENGE, 'x-forwarded-proto': 'https' },
    });
    assert.equal(requests[0].url, '/db/auth/get-session?neon_auth_session_verifier=abc');
    assert.equal(requests[0].headers.cookie, CHALLENGE);
    // Browsers send no Origin here, so the app gives its own address
    assert.equal(requests[0].headers.origin, server.base.replace('http:', 'https:'));
});

test('signing out works without a body, also when Vercel has read the request', async (t) => {
    const wrap = (handler) => async (req, res) => {
        for await (const chunk of req) void chunk;
        Object.defineProperty(req, 'body', { get: () => undefined });
        return handler(req, res);
    };
    for (const options of [{}, { wrap }]) {
        const { call, requests } = await start(t, options);
        assert.equal((await call('sign-out', { method: 'POST' })).status, 200);
        assert.equal(requests[0].body, '{}');
    }
});

test('other sites and unknown routes never reach the sign-in service', async (t) => {
    const { call, requests, server } = await start(t);
    for (const origin of ['https://evil.example', 'null']) {
        const res = await call('sign-out', { method: 'POST', headers: { origin } });
        assert.equal(res.status, 403, origin);
    }
    assert.equal((await fetch(`${server.base}/api/auth/sign-out`, { method: 'POST' })).status, 403);
    for (const name of ['admin/list-users', 'sign-out', 'token/anonymous', '..%2fadmin', '']) {
        assert.equal((await call(name)).status, 404, name);
    }
    assert.equal(requests.length, 0);
});

test('sign-in problems come with a message that the app can show', async (t) => {
    const refused = await start(t, {
        reply: (res) => {
            res.statusCode = 401;
            res.end('{"message":"Invalid email or password"}');
        },
    });
    const wrong = await refused.call('sign-in/email', { method: 'POST', body: '{}' });
    assert.equal(wrong.status, 401);
    assert.equal((await wrong.json()).message, 'Invalid email or password');

    for (let i = 0; i < 19; i += 1) await refused.call('sign-in/email', { method: 'POST', body: '{}' });
    const limited = await refused.call('sign-in/email', { method: 'POST', body: '{}' });
    assert.equal(limited.status, 429);
    assert.match((await limited.json()).message, /Too many requests/);
    // Someone who is signed in already is not affected
    assert.equal((await refused.call('get-session')).status, 401);

    t.mock.method(console, 'error', () => {});
    const down = await start(t, { reply: (res) => res.destroy() });
    const failed = await down.call('get-session');
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).message, /not answering/);
});
