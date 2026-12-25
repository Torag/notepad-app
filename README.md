# Notepad

A notes app that works offline, formats text for WhatsApp, and syncs across your devices.

Built by Torag.

## What it does

- **Two editing modes.** *Text* is a rich editor with headings, lists, colours and links. *WhatsApp* uses `*bold*`, `_italic_` and `~strike~`. Switching converts the note.
- **Find and organise.** Search and replace, tags, pinned notes, templates, and a command palette (Ctrl+K).
- **Tasks** with reminders.
- **Trash with Undo**, so a deleted note can come back.
- **No account needed.** Notes are saved in the browser and stay available offline. The app can be installed.
- **With an account**, notes, tasks, tags and templates sync between devices, and a note can be shared as a read-only link.
- **Import and export.** Open `.txt` and `.md`, save as `.txt` or `.doc`, and back everything up as `.json`.

## Run it on your computer

You need Node.js 22.18 or newer and a [Neon](https://neon.com) project with Neon Auth switched on.

```bash
npm ci
cp .env.example .env.local   # then fill in the values
npm run dev                  # builds the app and starts it on http://127.0.0.1:4173
```

`npm test` runs the automated tests. They use a database in memory, so they need no Neon project.

## Settings

The app reads these from the environment, or from `.env.local` or `.env`.

| Name | Needed | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Pooled Postgres connection string |
| `NEON_AUTH_BASE_URL` | yes | Address of the sign-in service |
| `NEON_AUTH_JWKS_URL` | yes | Address of its public keys |
| `DATABASE_URL_UNPOOLED` | no | Direct connection for the database setup at start |
| `PORT` | no | Port to listen on, 4173 by default |
| `HOST` | no | Address to listen on, `127.0.0.1` by default. Most hosts need `0.0.0.0` |
| `TRUST_PROXY` | no | Set to `1` when the host puts its own proxy in front of the app. Without it, all visitors share one rate limit |
| `PUBLIC_URL` | no | Public address of the app, read by the build for link previews |
| `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` | no | AI model for the note assistant. Without them it uses built-in rules |

## Put it online

The app needs a host that runs a Node.js server. Static hosting such as GitHub Pages is not enough.

1. Set the variables above on the host.
2. Build command: `npm ci --include=dev && npm run build`
3. Start command: `npm start`. It adds missing database tables and columns, and never removes any.
4. Health check path: `/`. The path `/api/health` also asks the database, which keeps a Neon database from going to sleep.
5. In Neon Auth, add the public address as a trusted domain and work through the [production checklist](https://neon.com/docs/auth/production-checklist).

## Where things are

| Folder | Contents |
| --- | --- |
| `js/`, `css/`, `index.html`, `sw.js` | The app in the browser |
| `server/` | Web server, API and database queries |
| `scripts/build.mjs` | Builds everything into `dist/` |
| `tests/` | Automated tests |

© 2026 Torag
