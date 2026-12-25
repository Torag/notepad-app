import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from '@neon/env';
import neonConfig from '../neon.ts';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Load .env.local or .env into process.env if present (without overriding existing env vars).
 */
export function loadLocalEnvFiles() {
    for (const filename of ['.env.local', '.env']) {
        const filePath = path.join(ROOT_DIR, filename);
        if (!fs.existsSync(filePath)) continue;

        process.loadEnvFile(filePath);
        break;
    }
}

export function getAppEnv() {
    loadLocalEnvFiles();
    const env = parseEnv(neonConfig, [
        'DATABASE_URL',
        'NEON_AUTH_BASE_URL',
        'NEON_AUTH_JWKS_URL',
    ]);
    return {
        databaseUrl: env.postgres.databaseUrl,
        databaseUrlUnpooled: process.env.DATABASE_URL_UNPOOLED || env.postgres.databaseUrl,
        authBaseUrl: env.auth.baseUrl,
        authJwksUrl: env.auth.jwksUrl,
        rootDir: ROOT_DIR,
    };
}
