/**
 * Read the settings from the environment. This file opens no files itself, so that Vercel,
 * which packs every file the code mentions, never comes across .env.local.
 */
export function getAppEnv(env = process.env) {
    const missing = ['DATABASE_URL', 'NEON_AUTH_BASE_URL'].filter((name) => !env[name]);
    if (missing.length > 0) {
        throw new Error(
            `Missing settings: ${missing.join(', ')}. ` +
                'Add them on your host, or to .env.local on your own computer. See .env.example.'
        );
    }
    const authBaseUrl = env.NEON_AUTH_BASE_URL.replace(/\/+$/, '');
    return {
        databaseUrl: env.DATABASE_URL,
        databaseUrlUnpooled: env.DATABASE_URL_UNPOOLED || env.DATABASE_URL,
        authBaseUrl,
        // Neon's Vercel integration does not set this one
        authJwksUrl: env.NEON_AUTH_JWKS_URL || `${authBaseUrl}/.well-known/jwks.json`,
    };
}
