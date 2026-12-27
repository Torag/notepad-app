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

You need Node.js 22.18 to 24 and a [Neon](https://neon.com) project with Neon Auth switched on.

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
| `NEON_AUTH_JWKS_URL` | no | Address of its public keys. By default `NEON_AUTH_BASE_URL` + `/.well-known/jwks.json` |
| `DATABASE_URL_UNPOOLED` | no | Direct connection for the database setup |
| `PORT` | no | Port to listen on, 4173 by default. Not used on Vercel |
| `HOST` | no | Address to listen on, `127.0.0.1` by default. Not used on Vercel |
| `TRUST_PROXY` | no | Set to `1` when the host puts its own proxy in front of the app. Without it, all visitors share one rate limit. Not used on Vercel |
| `PUBLIC_URL` | no | Public address of the app, read by the build for link previews. Vercel knows it already |
| `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` | no | AI model for the note assistant. Without them it uses built-in rules |

Neon's connection strings contain `sslmode=require`, which makes the database driver print a security warning at every start. The connection is encrypted and checked all the same. Change it to `sslmode=verify-full` to get rid of the warning.

## Put it online

### On Vercel

[vercel.json](vercel.json) holds all build settings, so there is nothing to fill in except the variables.

1. [Import the repository](https://vercel.com/new). Before the first deployment, add `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `NEON_AUTH_BASE_URL`. The first deployment is public right away.
2. Give these variables to **Production** only. If the import page does not offer the choice, change it afterwards under *Environment Variables* in the project. Preview deployments then stop with "Missing settings" instead of working on your live database. For previews with a database of their own, connect the project through [Neon's Vercel integration](https://neon.com/docs/guides/neon-managed-vercel-integration).
3. Deploy. Every deployment builds the app and adds missing database tables and columns. It never removes any. After that, every push to `main` goes live by itself.
4. In Neon Auth, add the exact address of the app, such as `https://your-app.vercel.app`, as a trusted domain. Sign-in does not work without it. Do not add `https://*.vercel.app`, which would trust every site on Vercel.
5. Work through Neon's [production checklist](https://neon.com/docs/auth/production-checklist).

Good to know:

- The API runs in Singapore (`regions` in `vercel.json`), next to the database it was written for. If your Neon project is somewhere else, change it to the [nearest region](https://vercel.com/docs/regions#region-list).
- Vercel accepts at most 4.5 MB per request. That is about 4.5 million Latin or 1.5 million Bengali letters in one note.
- Rate limits are counted per running copy of the function. For a strict limit, add a rule in Vercel's firewall.
- Keep *Enable access to System Environment Variables* switched on in the project settings. The app needs it for link previews and to close unused database connections.

### On another host

Any host that runs a Node.js server works. Static hosting such as GitHub Pages is not enough.

1. Set the variables on the host, usually also `HOST=0.0.0.0` and `TRUST_PROXY=1`.
2. Build command: `npm ci --include=dev && npm run build`
3. Start command: `npm start`. It also adds missing database tables and columns.
4. Health check path: `/`. The path `/api/health` also asks the database, which keeps a Neon database from going to sleep.
5. Add the public address in Neon Auth, as in steps 4 and 5 above.

## Where things are

| Folder | Contents |
| --- | --- |
| `js/`, `css/`, `index.html`, `sw.js` | The app in the browser |
| `server/` | Web server, API and database queries |
| `api/index.mjs`, `vercel.json` | The same API as a Vercel function, and the Vercel settings |
| `scripts/build.mjs` | Builds everything into `dist/` |
| `tests/` | Automated tests |

© 2026 Torag
