import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ASSIST_MODES, localAssist } from '../js/local-assist.js';
import { RICH_DOC_PREFIX, isRichContent, sanitizeRichHtml } from '../js/rich-format.js';
import {
    deleteUserAccount,
    deleteUserAvatar,
    getSharedNote,
    getUserAvatar,
    getUserNotes,
    getUserTodos,
    saveUserAvatar,
    shareUserNote,
    syncUserLibrary,
    syncUserNotes,
    syncUserTodos,
    unshareUserNote,
} from './db.mjs';
import { createRateLimiter } from './rate-limit.mjs';

const ALLOWED_AVATAR_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
]);
const MAX_AVATAR_BYTES = 512 * 1024;
// The app uploads in batches of about 2 MB; this leaves room for one very large note
const MAX_SYNC_BODY = 16 * 1024 * 1024;
const MAX_AI_CHARS = 12000;

const MINUTE = 60 * 1000;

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

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderSharedHtmlPage(note) {
    const titleEsc = escapeHtml(note.title || 'Shared Note');
    const isRich = isRichContent(note.content);
    const bodyHtml = isRich
        ? sanitizeRichHtml(note.content.slice(RICH_DOC_PREFIX.length))
        : escapeHtml(note.content);
    const updatedStr = escapeHtml(new Date(note.updatedAt).toLocaleString());

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${titleEsc} — Shared Note</title>
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f3f4f6; color: #18181b; padding: 24px 16px; }
  @media (prefers-color-scheme: dark) { body { background: #111113; color: #f4f4f5; } .card { background: #1c1c1f !important; border-color: #323238 !important; } .meta { color: #a1a1aa !important; } code, pre { background: #242428 !important; } }
  .card { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 14px; padding: 24px; box-shadow: 0 10px 28px rgba(0,0,0,0.08); }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; border-bottom: 1px solid rgba(127,127,127,0.2); padding-bottom: 12px; margin-bottom: 16px; }
  h1 { margin: 0; font-size: 1.35rem; }
  .meta { font-size: 0.8rem; color: #71717a; }
  .body { line-height: 1.65; ${isRich ? '' : 'white-space: pre-wrap; '}overflow-wrap: break-word; }
  .body h1 { font-size: 1.5rem; margin: 0.5rem 0; }
  .body h2 { font-size: 1.25rem; margin: 0.5rem 0; }
  .body h3 { font-size: 1.08rem; margin: 0.4rem 0; }
  .body p { margin: 0 0 0.45rem; }
  .body ul, .body ol { margin: 0.35rem 0 0.5rem 1.4rem; }
  .body blockquote { margin: 0.45rem 0; padding: 0.35rem 0.75rem; border-left: 3px solid #3b82f6; opacity: 0.9; }
  .body pre { padding: 0.65rem; border-radius: 8px; overflow-x: auto; background: #f4f4f5; }
  .actions { margin-top: 20px; padding-top: 12px; border-top: 1px solid rgba(127,127,127,0.2); display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; }
  a { color: #0066cc; text-decoration: none; font-weight: 500; }
</style>
</head>
<body>
  <article class="card">
    <div class="top">
      <h1>${titleEsc}</h1>
      <span class="meta">Updated ${updatedStr}</span>
    </div>
    <div class="body">${bodyHtml}</div>
    <div class="actions">
      <span class="meta">Read-only shared note</span>
      <a href="/">Open Notepad App</a>
    </div>
  </article>
</body>
</html>`;
}

class HttpError extends Error {
    constructor(status, message, headers = {}) {
        super(message);
        this.status = status;
        this.headers = headers;
    }
}

async function readJsonBody(req, maxBytes) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        total += chunk.length;
        if (total > maxBytes) {
            throw new HttpError(413, 'Payload too large', { Connection: 'close' });
        }
        chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    let body;
    try {
        body = raw ? JSON.parse(raw) : {};
    } catch {
        throw new HttpError(400, 'Invalid JSON body');
    }
    if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid JSON body');
    return body;
}

function decodePart(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        throw new HttpError(400, 'Bad request');
    }
}

async function runAiAssist(mode, text) {
    const baseUrl = (process.env.NEON_AI_GATEWAY_BASE_URL || '').replace(/\/+$/, '');
    const apiKey = process.env.NEON_AI_GATEWAY_TOKEN || '';

    if (!baseUrl || !apiKey) {
        return localAssist(mode, text);
    }

    try {
        const modelsRes = await fetch(`${baseUrl}/v1/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(10_000),
        });
        if (!modelsRes.ok) {
            return localAssist(mode, text);
        }
        const modelsJson = await modelsRes.json();
        const enabledModel = Array.isArray(modelsJson?.data)
            ? modelsJson.data.find((m) => m.enabled !== false)
            : null;
        if (!enabledModel?.id) {
            return localAssist(mode, text);
        }

        const prompts = {
            summarize: 'Summarize the following note into 3-5 concise bullet points using "- " bullets:',
            whatsapp: 'Rewrite and polish the following text as a clean WhatsApp message using *bold*, _italic_, and "- " bullets where helpful. Return only the formatted message:',
            'extract-tasks': 'Extract concrete action items from this note as a JSON array of short task strings, e.g. ["Task 1", "Task 2"]. Return ONLY valid JSON:',
        };

        const chatRes = await fetch(`${baseUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model: enabledModel.id,
                messages: [
                    { role: 'system', content: prompts[mode] || prompts.summarize },
                    { role: 'user', content: text.slice(0, MAX_AI_CHARS) },
                ],
                temperature: 0.3,
            }),
            signal: AbortSignal.timeout(45_000),
        });

        if (!chatRes.ok) {
            return localAssist(mode, text);
        }
        const chatJson = await chatRes.json();
        const content = chatJson?.choices?.[0]?.message?.content?.trim() || '';
        if (!content) return localAssist(mode, text);

        if (mode === 'extract-tasks') {
            try {
                const parsed = JSON.parse(content.replace(/^```json?\s*|\s*```$/g, ''));
                if (Array.isArray(parsed)) {
                    const todos = parsed.map((x) => String(x).trim()).filter(Boolean).slice(0, 10);
                    return { todos, result: todos.map((t) => `- ${t}`).join('\n'), engine: 'neon-ai-gateway' };
                }
            } catch {
                // Fall through to line parsing
            }
        }
        return { result: content, todos: [], engine: 'neon-ai-gateway' };
    } catch {
        return localAssist(mode, text);
    }
}

function buildSecurityHeaders(authOrigin) {
    return {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
        'Content-Security-Policy': [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            // Text color, size and alignment in notes are style attributes; sanitizeRichHtml limits what they hold
            "style-src-attr 'unsafe-inline'",
            // Profile pictures may come from Google, GitHub or a pasted address
            "img-src 'self' data: blob: https: http:",
            `connect-src 'self' ${authOrigin}`,
            "object-src 'none'",
            "base-uri 'none'",
            `form-action 'self' ${authOrigin}`,
            "frame-ancestors 'none'",
        ].join('; '),
    };
}

const SHARE_PAGE_HEADERS = {
    'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-store',
};

/**
 * Create the Node.js HTTP server wiring Postgres, Neon Auth JWT verification, and static assets.
 * @param {object} params
 * @param {boolean} [params.trustProxy] take the visitor's address from X-Forwarded-For; only behind your own proxy
 */
export function createAppServer({ pool, authBaseUrl, jwksUrl, staticDir, verifyToken, trustProxy = false }) {
    const resolvedStaticDir = path.resolve(staticDir);
    const jwks = verifyToken ? null : createRemoteJWKSet(new URL(jwksUrl));
    const issuer = new URL(authBaseUrl).origin;
    const securityHeaders = buildSecurityHeaders(issuer);
    const limiter = createRateLimiter();

    async function authenticate(req) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
            return null;
        }
        const token = authHeader.slice(7).trim();
        if (!token) return null;

        try {
            const payload = verifyToken
                ? await verifyToken(token)
                : (await jwtVerify(token, jwks, { issuer })).payload;
            return payload && payload.sub ? String(payload.sub) : null;
        } catch {
            return null;
        }
    }

    async function requireUser(req) {
        const userId = await authenticate(req);
        if (!userId) throw new HttpError(401, 'Unauthorized');
        return userId;
    }

    function limit(name, who, max, windowMs = MINUTE) {
        const retryAfterMs = limiter.hit(`${name}:${who}`, max, windowMs);
        if (retryAfterMs > 0) {
            throw new HttpError(429, 'Too many requests. Please wait a moment and try again.', {
                'Retry-After': String(Math.ceil(retryAfterMs / 1000)),
            });
        }
    }

    function getClientAddress(req) {
        if (trustProxy) {
            // The last entry is the one our own proxy added; earlier ones can be made up by the visitor
            const last = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
            if (last) return last;
        }
        return req.socket.remoteAddress || 'unknown';
    }

    function sendText(res, status, text) {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(text);
    }

    async function serveStatic(pathname, res) {
        const rel = pathname === '/' ? 'index.html' : decodePart(pathname).replace(/^[\\/]+/, '');
        const fullPath = path.resolve(resolvedStaticDir, rel);
        const inside = path.relative(resolvedStaticDir, fullPath);

        // Never serve anything outside the folder, or hidden files such as .env
        const isAllowed =
            inside && !path.isAbsolute(inside) && !inside.split(path.sep).some((part) => part.startsWith('.'));
        const type = MIME_TYPES[path.extname(fullPath).toLowerCase()];
        if (!isAllowed || !type) {
            sendText(res, 404, 'Not Found');
            return;
        }

        let data;
        try {
            data = await fs.readFile(fullPath);
        } catch {
            sendText(res, 404, 'Not Found');
            return;
        }
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        res.end(data);
    }

    async function handleSync(req, res, userId, { field, sync }) {
        limit('sync', userId, 240);
        const body = await readJsonBody(req, MAX_SYNC_BODY);
        if (!Array.isArray(body[field])) {
            throw new HttpError(400, `Expected { ${field}: [] }`);
        }
        const result = await sync(pool, userId, body[field], { partial: body.partial === true });
        sendJson(res, 200, Array.isArray(result) ? { [field]: result } : result);
    }

    async function handleRequest(req, res) {
        const method = (req.method || 'GET').toUpperCase();
        const target = req.url || '/';
        if (!target.startsWith('/')) throw new HttpError(400, 'Bad request');
        const { pathname } = new URL(`http://localhost${target}`);
        const route = `${method} ${pathname}`;

        if (pathname.startsWith('/api/') || pathname.startsWith('/share/')) {
            limit('address', getClientAddress(req), 600);
        }

        switch (route) {
            case 'GET /api/health':
                await pool.query('SELECT 1 AS ok');
                sendJson(res, 200, {
                    ok: true,
                    postgres: true,
                    authConfigured: Boolean(authBaseUrl && jwksUrl),
                });
                return;

            case 'GET /api/config':
                sendJson(res, 200, { authUrl: authBaseUrl });
                return;

            case 'GET /api/notes':
                sendJson(res, 200, { notes: await getUserNotes(pool, await requireUser(req)) });
                return;

            case 'POST /api/notes/sync':
                await handleSync(req, res, await requireUser(req), { field: 'notes', sync: syncUserNotes });
                return;

            case 'GET /api/todos':
                sendJson(res, 200, { todos: await getUserTodos(pool, await requireUser(req)) });
                return;

            case 'POST /api/todos/sync':
                await handleSync(req, res, await requireUser(req), { field: 'todos', sync: syncUserTodos });
                return;

            case 'POST /api/library/sync':
                await handleSync(req, res, await requireUser(req), { field: 'items', sync: syncUserLibrary });
                return;

            case 'POST /api/notes/share': {
                const userId = await requireUser(req);
                limit('share', userId, 30);
                const body = await readJsonBody(req, MAX_SYNC_BODY);
                if (typeof body.noteId !== 'string' || !body.noteId.trim()) {
                    throw new HttpError(400, 'Expected { noteId, title, content }');
                }
                const shared = await shareUserNote(pool, userId, {
                    noteId: body.noteId,
                    title: body.title,
                    content: body.content,
                });
                sendJson(res, 200, {
                    ...shared,
                    shareUrl: `/share/${encodeURIComponent(shared.shareId)}`,
                });
                return;
            }

            case 'POST /api/ai/assist': {
                const userId = await requireUser(req);
                limit('ai', userId, 10);
                const body = await readJsonBody(req, MAX_SYNC_BODY);
                const mode = body.mode ?? 'summarize';
                if (!ASSIST_MODES.includes(mode)) throw new HttpError(400, 'Unknown assistant action');
                const text = typeof body.text === 'string' ? body.text : '';
                sendJson(res, 200, await runAiAssist(mode, text));
                return;
            }

            case 'DELETE /api/account': {
                const userId = await requireUser(req);
                sendJson(res, 200, { deleted: await deleteUserAccount(pool, userId) });
                return;
            }

            case 'POST /api/profile/avatar': {
                const userId = await requireUser(req);
                limit('avatar', userId, 10);
                const body = await readJsonBody(req, 1024 * 1024);
                const contentType = typeof body.contentType === 'string' ? body.contentType.toLowerCase() : '';
                const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
                if (!ALLOWED_AVATAR_TYPES.has(contentType)) {
                    throw new HttpError(400, 'Unsupported image type. Use PNG, JPEG, WebP, or GIF.');
                }
                const buf = Buffer.from(dataBase64, 'base64');
                if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
                    throw new HttpError(400, 'Image must be between 1 byte and 512 KB.');
                }
                const updatedAt = await saveUserAvatar(pool, userId, contentType, buf);
                sendJson(res, 200, {
                    avatarUrl: `/api/avatars/${encodeURIComponent(userId)}?v=${updatedAt}`,
                });
                return;
            }

            case 'DELETE /api/profile/avatar':
                await deleteUserAvatar(pool, await requireUser(req));
                sendJson(res, 200, { deleted: true });
                return;

            default:
                break;
        }

        if (method === 'DELETE' && pathname.startsWith('/api/notes/share/')) {
            const userId = await requireUser(req);
            const noteId = decodePart(pathname.slice('/api/notes/share/'.length));
            sendJson(res, 200, { revoked: await unshareUserNote(pool, userId, noteId) });
            return;
        }

        if (method === 'GET' && pathname.startsWith('/share/')) {
            const shareId = decodePart(pathname.slice('/share/'.length));
            const shared = shareId ? await getSharedNote(pool, shareId) : null;
            for (const [name, value] of Object.entries(SHARE_PAGE_HEADERS)) res.setHeader(name, value);
            if (!shared) {
                sendText(res, 404, 'Shared note not found or link was revoked.');
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderSharedHtmlPage(shared));
            return;
        }

        if (method === 'GET' && pathname.startsWith('/api/avatars/')) {
            const targetUserId = decodePart(pathname.slice('/api/avatars/'.length));
            const avatar = targetUserId ? await getUserAvatar(pool, targetUserId) : null;
            if (!avatar) {
                sendText(res, 404, 'Not Found');
                return;
            }
            res.writeHead(200, {
                'Content-Type': avatar.contentType,
                'Content-Length': avatar.data.length,
                'Cache-Control': 'public, max-age=31536000, immutable',
            });
            res.end(avatar.data);
            return;
        }

        if (pathname.startsWith('/api/')) throw new HttpError(404, 'API route not found');

        if (method === 'GET' || method === 'HEAD') {
            await serveStatic(pathname, res);
            return;
        }
        sendText(res, 405, 'Method Not Allowed');
    }

    return http.createServer(async (req, res) => {
        for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
        try {
            await handleRequest(req, res);
        } catch (err) {
            const isExpected = err instanceof HttpError;
            if (!isExpected) console.error('Server error:', err);
            if (res.headersSent || res.destroyed) {
                res.destroy();
                return;
            }
            if (isExpected) {
                for (const [name, value] of Object.entries(err.headers)) res.setHeader(name, value);
            }
            sendJson(res, isExpected ? err.status : 500, {
                error: isExpected ? err.message : 'Internal server error',
            });
        }
    });
}
