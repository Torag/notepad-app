import { getAppEnv } from './env.mjs';
import { runMigrations } from './db.mjs';

const env = getAppEnv();
await runMigrations(env.databaseUrlUnpooled);
console.log('Database migration complete (public.notes ready).');
