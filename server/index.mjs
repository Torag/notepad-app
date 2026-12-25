import fs from 'node:fs';
import path from 'node:path';
import { getAppEnv } from './env.mjs';
import { ROOT_DIR, loadLocalEnvFiles } from './local-env.mjs';
import { createDbPool, runMigrations } from './db.mjs';
import { createAppServer } from './app.mjs';

const distDir = path.join(ROOT_DIR, 'dist');
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    // Never fall back to the project folder: it contains .env.local
    console.error('The app has not been built yet. Run "npm run build" first, or use "npm run dev".');
    process.exit(1);
}

loadLocalEnvFiles();
const env = getAppEnv();
await runMigrations(env.databaseUrlUnpooled);

const pool = createDbPool(env.databaseUrl);

const server = createAppServer({
    pool,
    authBaseUrl: env.authBaseUrl,
    jwksUrl: env.authJwksUrl,
    staticDir: distDir,
    trustProxy: process.env.TRUST_PROXY === '1',
});

const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || '127.0.0.1';

server.listen(port, host, () => {
    console.log(`Notepad app running at http://${host}:${port}`);
});

function shutdown() {
    server.close(async () => {
        await pool.end();
        process.exit(0);
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
