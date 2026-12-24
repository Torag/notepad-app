import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import {
    deleteUserAccount,
    deleteUserAvatar,
    getSharedNote,
    getUserAvatar,
    getUserNotes,
    getUserTodos,
    saveUserAvatar,
    shareUserNote,
    syncUserNotes,
    syncUserTodos,
    unshareUserNote,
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
    const contentJson = JSON.stringify(note.content || '').replace(/</g, '\\u003c');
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
  .body { line-height: 1.65; white-space: pre-wrap; overflow-wrap: break-word; }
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
    <div id="sharedBody" class="body"></div>
    <div class="actions">
      <span class="meta">Read-only shared note</span>
      <a href="/">Open Notepad App</a>
    </div>
  </article>
  <script>
    document.getElementById('sharedBody').textContent = ${contentJson};
  </script>
</body>
</html>`;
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

function localAiFallback(mode, text) {
    const cleaned = (text || '').trim();
    if (!cleaned) {
        return { result: '', todos: [], engine: 'local' };
    }

    if (mode === 'extract-tasks') {
        const lines = cleaned
            .split(/\r?\n/)
            .map((l) => l.replace(/^\s*(?:[-*]|\d+\.|\[[ xX]?\])\s*/, '').trim())
            .filter((l) => l.length >= 3 && l.length <= 200);
        const candidates = lines.slice(0, 8);
        return {
            todos: candidates,
            result: candidates.map((c) => `- ${c}`).join('\n'),
            engine: 'local',
        };
    }

    if (mode === 'whatsapp') {
        const lines = cleaned.split(/\r?\n/);
        const formatted = lines
            .map((l, idx) => {
                const t = l.trim();
                if (!t) return '';
                if (idx === 0 && t.length < 80 && !/[.!?]$/.test(t) && !/^[*_~`>-]/.test(t)) {
                    return `*${t}*`;
                }
                return t;
            })
            .join('\n');
        return { result: formatted, todos: [], engine: 'local' };
    }

    // summarize
    const sentences = cleaned
        .replace(/\s+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .filter(Boolean);
    const summaryLines = sentences.slice(0, 3);
    return {
        result: summaryLines.map((s) => `- ${s}`).join('\n'),
        todos: [],
        engine: 'local',
    };
}

async function runAiAssist(mode, text) {
    const baseUrl = (process.env.NEON_AI_GATEWAY_BASE_URL || '').replace(/\/+$/, '');
    const apiKey = process.env.NEON_AI_GATEWAY_TOKEN || '';

    if (!baseUrl || !apiKey) {
        return localAiFallback(mode, text);
    }

    try {
        const modelsRes = await fetch(`${baseUrl}/v1/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!modelsRes.ok) {
            return localAiFallback(mode, text);
        }
        const modelsJson = await modelsRes.json();
        const enabledModel = Array.isArray(modelsJson?.data)
            ? modelsJson.data.find((m) => m.enabled !== false)
            : null;
        if (!enabledModel?.id) {
            return localAiFallback(mode, text);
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
                    { role: 'user', content: text.slice(0, 12000) },
                ],
                temperature: 0.3,
            }),
        });

        if (!chatRes.ok) {
            return localAiFallback(mode, text);
        }
        const chatJson = await chatRes.json();
        const content = chatJson?.choices?.[0]?.message?.content?.trim() || '';
        if (!content) return localAiFallback(mode, text);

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
        return localAiFallback(mode, text);
    }
}

/**
 * Create the Node.js HTTP server wiring Postgres, Neon Auth JWT verification, and static assets.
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
                const { notes, purgedIds } = await syncUserNotes(pool, userId, body.notes);
                sendJson(res, 200, { notes, purgedIds });
                return;
            }

            if (pathname === '/api/notes/share' && method === 'POST') {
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
                if (!body || typeof body.noteId !== 'string' || !body.noteId.trim()) {
                    sendJson(res, 400, { error: 'Expected { noteId, title, content }' });
                    return;
                }
                const shared = await shareUserNote(pool, userId, {
                    noteId: body.noteId.slice(0, 128),
                    title: typeof body.title === 'string' ? body.title.slice(0, 200) : 'Untitled Note',
                    content: typeof body.content === 'string' ? body.content : '',
                });
                sendJson(res, 200, {
                    ...shared,
                    shareUrl: `/share/${encodeURIComponent(shared.shareId)}`,
                });
                return;
            }

            if (pathname.startsWith('/api/notes/share/') && method === 'DELETE') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                const noteId = decodeURIComponent(pathname.slice('/api/notes/share/'.length));
                const revoked = await unshareUserNote(pool, userId, noteId);
                sendJson(res, 200, { revoked });
                return;
            }

            if (pathname.startsWith('/share/') && method === 'GET') {
                const shareId = decodeURIComponent(pathname.slice('/share/'.length));
                const shared = shareId ? await getSharedNote(pool, shareId) : null;
                if (!shared) {
                    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end('Shared note not found or link was revoked.');
                    return;
                }
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-store',
                });
                res.end(renderSharedHtmlPage(shared));
                return;
            }

            if (pathname === '/api/ai/assist' && method === 'POST') {
                let body;
                try {
                    body = await readJsonBody(req);
                } catch (err) {
                    sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
                    return;
                }
                const mode = typeof body?.mode === 'string' ? body.mode : 'summarize';
                const text = typeof body?.text === 'string' ? body.text : '';
                const output = await runAiAssist(mode, text);
                sendJson(res, 200, output);
                return;
            }

            if (pathname === '/api/todos' && method === 'GET') {
                const userId = await authenticate(req);
                if (!userId) {
                    sendJson(res, 401, { error: 'Unauthorized' });
                    return;
                }
                const todos = await getUserTodos(pool, userId);
                sendJson(res, 200, { todos });
                return;
            }

            if (pathname === '/api/todos/sync' && method === 'POST') {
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
                if (!body || !Array.isArray(body.todos)) {
                    sendJson(res, 400, { error: 'Expected { todos: [] }' });
                    return;
                }
                const todos = await syncUserTodos(pool, userId, body.todos);
                sendJson(res, 200, { todos });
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
