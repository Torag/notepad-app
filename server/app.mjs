import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream';
import zlib from 'node:zlib';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ASSIST_MODES, localAssist } from '../js/local-assist.js';
import { MAX_SHARED_CHARS, RICH_DOC_PREFIX, isRichContent, sanitizeRichHtml } from '../js/rich-format.js';
import { forwardAuthRequest, isAuthRoute, isGuessableRoute } from './auth-proxy.mjs';
import {
    deleteUserAccount,
    deleteUserAvatar,
    getSharedNote,
    getUserAvatar,
    saveUserAvatar,
    shareUserNote,
    syncUserLibrary,
    syncUserNotes,
    syncUserTodos,
    unshareUserNote,
} from './db.mjs';
import { createRateLimiter } from './rate-limit.mjs';
import { buildSecurityHeaders } from './security-headers.mjs';

const ALLOWED_AVATAR_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
]);
const MAX_AVATAR_BYTES = 512 * 1024;
// The app uploads in batches of about 2 MB; this leaves room for one very large note
const MAX_SYNC_BODY = 16 * 1024 * 1024;
// One shared note: a character takes up to 6 bytes in JSON
const MAX_SHARE_BODY = 7 * 1024 * 1024;
const MAX_SMALL_BODY = 1024 * 1024;
const MIN_GZIP_BYTES = 4096;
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

const accepts = (req, encoding) => String(req.headers['accept-encoding'] || '').includes(encoding);

function sendJson(res, status, data) {
    const body = Buffer.from(JSON.stringify(data));
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    if (body.length < MIN_GZIP_BYTES || !accepts(res.req, 'gzip')) {
        res.writeHead(status, headers).end(body);
        return;
    }
    // A sync reply holds all of a user's notes. Vercel limits replies to 4.5 MB unless they are sent in parts.
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip' });
    const gzip = zlib.createGzip();
    pipeline(gzip, res, () => {});
    gzip.end(body);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** The page behind a share link. `title` and `meta` are plain text; `bodyHtml` must already be safe. */
function renderSharePage({ title, meta = '', bodyHtml, isPlainText = false }) {
    const titleEsc = escapeHtml(title);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${titleEsc} — Shared Note</title>
<meta name="description" content="A note shared with Notepad.">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Notepad">
<meta property="og:title" content="${titleEsc}">
<meta property="og:description" content="A note shared with Notepad.">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f3f4f6; color: #18181b; padding: 24px 16px; }
  @media (prefers-color-scheme: dark) { body { background: #111113; color: #f4f4f5; } .card { background: #1c1c1f !important; border-color: #323238 !important; } .meta { color: #a1a1aa !important; } code, pre { background: #242428 !important; } a { color: #6ea8fe !important; } }
  .card { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 14px; padding: 24px; box-shadow: 0 10px 28px rgba(0,0,0,0.08); }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; border-bottom: 1px solid rgba(127,127,127,0.2); padding-bottom: 12px; margin-bottom: 16px; }
  h1 { margin: 0; font-size: 1.35rem; }
  .meta { font-size: 0.8rem; color: #71717a; }
  .body { line-height: 1.65; ${isPlainText ? 'white-space: pre-wrap; ' : ''}overflow-wrap: break-word; }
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
      <span class="meta">${escapeHtml(meta)}</span>
    </div>
    <div class="body">${bodyHtml}</div>
    <div class="actions">
      <span class="meta">Notepad by Torag</span>
      <a href="/">Open Notepad App</a>
    </div>
  </article>
</body>
</html>`;
}

function renderSharedNote(note) {
    const isRich = isRichContent(note.content);
    // The server's own time zone means nothing to the reader, so name the one used
    const updated = new Date(note.updatedAt).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
    });
    return renderSharePage({
        title: note.title || 'Shared Note',
        meta: `Read-only · Updated ${updated} UTC`,
        bodyHtml: isRich
            ? sanitizeRichHtml(note.content.slice(RICH_DOC_PREFIX.length))
            : escapeHtml(note.content),
        isPlainText: !isRich,
    });
}

class HttpError extends Error {
    constructor(status, message, headers = {}) {
        super(message);
        this.status = status;
        this.headers = headers;
    }
}

async function readJsonBody(req, maxBytes) {
    const tooLarge = () => new HttpError(413, 'Payload too large', { Connection: 'close' });
    let parse;
    if ('body' in req) {
        // Vercel has already read the request: req.body holds the parsed JSON, or throws when it is not valid
        if (Number(req.headers['content-length']) > maxBytes) throw tooLarge();
        parse = () => req.body ?? {};
    } else {
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
            total += chunk.length;
            if (total > maxBytes) throw tooLarge();
            chunks.push(chunk);
        }
        parse = () => JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    }

    let body;
    try {
        body = parse();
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

const SHARE_PAGE_HEADERS = {
    'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-store',
};

/**
 * Create the function that answers every request: API, shared notes and the app's own files.
 * @param {object} params
 * @param {string} [params.staticDir] folder with the built app; left out on Vercel, which serves these files itself
 * @param {boolean} [params.trustProxy] take the visitor's address from X-Forwarded-For; only behind your own proxy
 */
export function createRequestHandler({ pool, authBaseUrl, jwksUrl, staticDir, verifyToken, trustProxy = false }) {
    const resolvedStaticDir = staticDir && path.resolve(staticDir);
    const jwks = verifyToken ? null : createRemoteJWKSet(new URL(jwksUrl));
    const issuer = new URL(authBaseUrl).origin;
    const securityHeaders = buildSecurityHeaders(issuer);
    const limiter = createRateLimiter();
    let warnedAboutProxy = false;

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
        } else if (req.headers['x-forwarded-for'] && !warnedAboutProxy) {
            warnedAboutProxy = true;
            console.warn(
                'Requests seem to come through a proxy, so all visitors share one rate limit. ' +
                    'If your host runs the app behind its own proxy, set TRUST_PROXY=1.'
            );
        }
        return req.socket.remoteAddress || 'unknown';
    }

    function sendText(res, status, text) {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(text);
    }

    function sendSharePage(res, status, html) {
        for (const [name, value] of Object.entries(SHARE_PAGE_HEADERS)) res.setHeader(name, value);
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
    }

    async function serveStatic(pathname, req, res) {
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

        // The build stores compressed copies next to the text files
        for (const [encoding, suffix] of [['br', '.br'], ['gzip', '.gz'], ['', '']]) {
            if (encoding && !accepts(req, encoding)) continue;
            const data = await fs.readFile(fullPath + suffix).catch(() => null);
            if (!data) continue;

            const etag = `"${crypto.createHash('sha1').update(data).digest('base64url')}"`;
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('ETag', etag);
            if (String(req.headers['if-none-match'] || '').includes(etag)) {
                res.writeHead(304).end();
                return;
            }
            if (encoding) res.setHeader('Content-Encoding', encoding);
            res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length }).end(data);
            return;
        }
        sendText(res, 404, 'Not Found');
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

    async function handleAuth(req, res, method, name, search) {
        if (!isAuthRoute(method, name)) throw new HttpError(404, 'API route not found');
        if (isGuessableRoute(name)) limit('sign-in', getClientAddress(req), 20);

        const { host, origin } = req.headers;
        // Browsers name the calling site on every POST. Another site must not act for a signed-in visitor.
        if (method === 'POST' && (!origin || !URL.canParse(origin) || new URL(origin).host !== host)) {
            throw new HttpError(403, 'This request did not come from the app.');
        }
        const proto = (trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()) || 'http';
        const body = method === 'POST' ? await readJsonBody(req, MAX_SMALL_BODY) : undefined;

        let reply;
        try {
            reply = await forwardAuthRequest({
                authBaseUrl,
                method,
                name,
                search,
                origin: method === 'POST' ? origin : `${proto}://${host}`,
                headers: req.headers,
                body,
            });
        } catch (err) {
            console.error('Sign-in service not reachable:', err);
            throw new HttpError(502, 'The sign-in service is not answering. Please try again in a moment.');
        }
        res.writeHead(reply.status, reply.headers).end(reply.body);
    }

    async function handleRequest(req, res) {
        const method = (req.method || 'GET').toUpperCase();
        const target = req.url || '/';
        if (!target.startsWith('/')) throw new HttpError(400, 'Bad request');
        const { pathname, search } = new URL(`http://localhost${target}`);
        const route = `${method} ${pathname}`;

        if (pathname.startsWith('/api/') || pathname.startsWith('/share/')) {
            limit('address', getClientAddress(req), 600);
        }

        if (pathname.startsWith('/api/auth/')) {
            await handleAuth(req, res, method, pathname.slice('/api/auth/'.length), search);
            return;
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

            case 'POST /api/notes/sync':
                await handleSync(req, res, await requireUser(req), { field: 'notes', sync: syncUserNotes });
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
                const body = await readJsonBody(req, MAX_SHARE_BODY);
                if (typeof body.noteId !== 'string' || !body.noteId.trim()) {
                    throw new HttpError(400, 'Expected { noteId, title, content }');
                }
                if (typeof body.content === 'string' && body.content.length > MAX_SHARED_CHARS) {
                    throw new HttpError(413, 'This note is too long to share.');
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
                const body = await readJsonBody(req, MAX_SMALL_BODY);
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
                const body = await readJsonBody(req, MAX_SMALL_BODY);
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
            limit('share-view', getClientAddress(req), 60);
            const shareId = decodePart(pathname.slice('/share/'.length));
            const shared = shareId ? await getSharedNote(pool, shareId) : null;
            if (!shared) throw new HttpError(404, 'Not Found');
            sendSharePage(res, 200, renderSharedNote(shared));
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

        if (method !== 'GET' && method !== 'HEAD') {
            sendText(res, 405, 'Method Not Allowed');
        } else if (resolvedStaticDir) {
            await serveStatic(pathname, req, res);
        } else {
            sendText(res, 404, 'Not Found');
        }
    }

    return async (req, res) => {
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
            const status = isExpected ? err.status : 500;
            if (String(req.url).startsWith('/share/')) {
                let text = 'This note is not shared any more, or the link is incomplete.';
                if (status === 429) text = err.message;
                if (status === 500) text = 'Something went wrong. Please try again in a moment.';
                sendSharePage(res, status, renderSharePage({ title: 'Note not available', bodyHtml: `<p>${text}</p>` }));
                return;
            }
            const message = isExpected ? err.message : 'Internal server error';
            // The sign-in client looks for "message"
            sendJson(res, status, String(req.url).startsWith('/api/auth/') ? { error: message, message } : { error: message });
        }
    };
}

export function createAppServer(options) {
    return http.createServer(createRequestHandler(options));
}
