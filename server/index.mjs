import fs from 'node:fs';
import path from 'node:path';
import { getAppEnv } from './env.mjs';
import { createDbPool, runMigrations } from './db.mjs';
import { createAppServer } from './app.mjs';

const env = getAppEnv();
await runMigrations(env.databaseUrlUnpooled);

const pool = createDbPool(env.databaseUrl);
const distDir = path.join(env.rootDir, 'dist');
const staticDir = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : env.rootDir;

const server = createAppServer({
    pool,
    authBaseUrl: env.authBaseUrl,
    jwksUrl: env.authJwksUrl,
    staticDir,
});

const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || '127.0.0.1';

server.listen(port, host, () => {
    console.log(`Notepad app running at http://${host}:${port} (serving ${path.basename(staticDir)})`);
});

function shutdown() {
    server.close(async () => {
        await pool.end();
        process.exit(0);
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
