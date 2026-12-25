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

        if (typeof process.loadEnvFile === 'function') {
            process.loadEnvFile(filePath);
        } else {
            const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const eqIdx = trimmed.indexOf('=');
                if (eqIdx === -1) continue;
                const key = trimmed.slice(0, eqIdx).trim();
                let value = trimmed.slice(eqIdx + 1).trim();
                if (
                    (value.startsWith('"') && value.endsWith('"')) ||
                    (value.startsWith("'") && value.endsWith("'"))
                ) {
                    value = value.slice(1, -1);
                }
                if (!(key in process.env)) {
                    process.env[key] = value;
                }
            }
        }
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
