import fs from 'node:fs';
import path from 'node:path';

export const ROOT_DIR = path.resolve(import.meta.dirname, '..');

/** On your own computer, read .env.local or .env. Settings that are already set win. */
export function loadLocalEnvFiles() {
    const file = ['.env.local', '.env'].map((name) => path.join(ROOT_DIR, name)).find(fs.existsSync);
    if (file) process.loadEnvFile(file);
}
