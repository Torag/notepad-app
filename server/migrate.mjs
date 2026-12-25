import { getAppEnv } from './env.mjs';
import { loadLocalEnvFiles } from './local-env.mjs';
import { runMigrations } from './db.mjs';

loadLocalEnvFiles();
await runMigrations(getAppEnv().databaseUrlUnpooled);
console.log('Database is ready.');
