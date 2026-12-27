import { attachDatabasePool } from '@vercel/functions/db-connections';
import { createRequestHandler } from '../server/app.mjs';
import { createDbPool } from '../server/db.mjs';
import { getAppEnv } from '../server/env.mjs';

// On Vercel this one function answers /api/* and /share/*; everything else is a static file.
// See vercel.json, which also sets up the database during the build.

const env = getAppEnv();

const pool = createDbPool(env.databaseUrl, { idleTimeoutMillis: 5_000 });
// Closes idle connections before Vercel pauses the function
attachDatabasePool(pool);

export default createRequestHandler({
    pool,
    authBaseUrl: env.authBaseUrl,
    jwksUrl: env.authJwksUrl,
    // Vercel always sets X-Forwarded-For itself, so visitors cannot make up an address
    trustProxy: true,
});
