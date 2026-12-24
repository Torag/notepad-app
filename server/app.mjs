import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import {
    deleteUserAccount,
    deleteUserAvatar,
    getUserAvatar,
    getUserNotes,
    saveUserAvatar,
    syncUserNotes,
} from './db.mjs';

const ALLOWED_AVATAR_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
]);
const MAX_AVATAR_BYTES = 512 * 1024;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
};

function sendJson(res, status, data) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
    res.end(body);
}

async function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        total += chunk.length;
        if (total > maxBytes) {
            throw new Error('Payload too large');
        }
        chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return raw ? JSON.parse(raw) : {};
}

/**
 * Create the Node.js HTTP server wiring Postgres, Neon Auth JWT verification, and static assets.
 * @param {object} options
 * @param {import('pg').Pool} options.pool
 * @param {string} options.authBaseUrl
 * @param {string} options.jwksUrl
 * @param {string} options.staticDir
 * @param {(token: string) => Promise<{ sub: string }>} [options.verifyToken]
 */
export function createAppServer({ pool, authBaseUrl, jwksUrl, staticDir, verifyToken }) {
    const resolvedStaticDir = path.resolve(staticDir);
    const jwks = verifyToken ? null : createRemoteJWKSet(new URL(jwksUrl));
    const issuer = new URL(authBaseUrl).origin;

    async function authenticate(req) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
            return null;
        }
        const token = authHeader.slice(7).trim();
        if (!token) return null;

        try {
            if (verifyToken) {
                const payload = await verifyToken(token);
                return payload && payload.sub ? String(payload.sub) : null;
            }
            const { payload } = await jwtVerify(token, jwks, { issuer });
            return payload && payload.sub ? String(payload.sub) : null;
        } catch {
            return null;
        }
    }

    async function serveStatic(reqPath, res) {
        const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
        const fullPath = path.resolve(resolvedStaticDir, rel);

        if (!fullPath.startsWith(resolvedStaticDir)) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Forbidden');
            return;
        }

        try {
            const data = await fs.readFile(fullPath);
            const ext = path.extname(fullPath).toLowerCase();
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            });
            res.end(data);
        } catch {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not Found');
        }
    }

    return http.createServer(async (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const pathname = url.pathname;
        const method = (req.method || 'GET').toUpperCase();

        try {
            if (pathname === '/api/health' && method === 'GET') {
                await pool.query('SELECT 1 AS ok');
                sendJson(res, 200, {
                    ok: true,
                    postgres: true,
                    authConfigured: Boolean(authBaseUrl && jwksUrl),
                });
                return;
            }

            if (pathname === '/api/config' && method === 'GET') {
                sendJson(res, 200, { authUrl: authBaseUrl });
                return;
            }

            if (pathname === '/api/notes' && method === 'GET') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                const notes = await getUserNotes(pool, userId);
                sendJson(res, 200, { notes });
                return;
            }

            if (pathname === '/api/notes/sync' && method === 'POST') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                let body;
                try {
                    body = await readJsonBody(req);
                } catch (err) {
                    sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
                    return;
                }
                if (!body || !Array.isArray(body.notes)) {
                    sendJson(res, 400, { error: 'Expected { notes: [] }' });
                    return;
                }
                const notes = await syncUserNotes(pool, userId, body.notes);
                sendJson(res, 200, { notes });
                return;
            }

            if (pathname === '/api/account' && method === 'DELETE') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                const deleted = await deleteUserAccount(pool, userId);
                sendJson(res, 200, { deleted });
                return;
            }

            if (pathname === '/api/profile/avatar' && method === 'POST') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                let body;
                try {
                    body = await readJsonBody(req, 1024 * 1024);
                } catch (err) {
                    sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
                    return;
                }
                const contentType = typeof body?.contentType === 'string' ? body.contentType.toLowerCase() : '';
                const dataBase64 = typeof body?.dataBase64 === 'string' ? body.dataBase64 : '';
                if (!ALLOWED_AVATAR_TYPES.has(contentType)) {
                    sendJson(res, 400, { error: 'Unsupported image type. Use PNG, JPEG, WebP, or GIF.' });
                    return;
                }
                const buf = Buffer.from(dataBase64, 'base64');
                if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
                    sendJson(res, 400, { error: 'Image must be between 1 byte and 512 KB.' });
                    return;
                }
                const updatedAt = await saveUserAvatar(pool, userId, contentType, buf);
                sendJson(res, 200, {
                    avatarUrl: `/api/avatars/${encodeURIComponent(userId)}?v=${updatedAt}`,
                });
                return;
            }

            if (pathname === '/api/profile/avatar' && method === 'DELETE') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                await deleteUserAvatar(pool, userId);
                sendJson(res, 200, { deleted: true });
                return;
            }

            if (pathname.startsWith('/api/avatars/') && method === 'GET') {
                const targetUserId = decodeURIComponent(pathname.slice('/api/avatars/'.length));
                if (!targetUserId) {
                    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end('Not Found');
                    return;
                }
                const avatar = await getUserAvatar(pool, targetUserId);
                if (!avatar) {
                    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end('Not Found');
                    return;
                }
                res.writeHead(200, {
                    'Content-Type': avatar.contentType,
                    'Content-Length': avatar.data.length,
                    'Cache-Control': 'public, max-age=31536000, immutable',
                    'X-Content-Type-Options': 'nosniff',
                });
                res.end(avatar.data);
                return;
            }

            if (pathname.startsWith('/api/')) {
                sendJson(res, 404, { error: 'API route not found' });
                return;
            }

            if (method === 'GET' || method === 'HEAD') {
                await serveStatic(pathname, res);
                return;
            }

            res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Method Not Allowed');
        } catch (err) {
            console.error('Server error:', err);
            sendJson(res, 500, { error: 'Internal server error' });
        }
    });
}
