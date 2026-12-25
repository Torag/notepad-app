import { buildSecurityHeaders } from './server/security-headers.mjs';

// Vercel runs this file for every deployment, with the project's settings.
// The wildcard only covers a run without them, and then the build stops at its database step.
const authOrigin = process.env.NEON_AUTH_BASE_URL
    ? new URL(process.env.NEON_AUTH_BASE_URL).origin
    : 'https://*.neon.tech';

export const config = {
    framework: null,
    // A function has no start of its own, so each deployment adds missing tables and columns here
    buildCommand: 'npm run build -- --no-compress && npm run db:migrate',
    outputDirectory: 'dist',
    // Only for "vercel dev"
    devCommand: 'npm run dev',
    functions: {
        'api/index.mjs': {
            // Singapore, next to the Neon database. Change it when the database moves.
            regions: ['sin1'],
            // The note assistant may wait up to 55 seconds for the AI model
            maxDuration: 60,
        },
    },
    rewrites: [
        { source: '/api/(.*)', destination: '/api' },
        { source: '/share/(.*)', destination: '/api' },
    ],
    // The function sends its own headers, which are stricter for shared notes
    headers: [
        {
            source: '/((?!api/|share/).*)',
            headers: Object.entries(buildSecurityHeaders(authOrigin)).map(([key, value]) => ({ key, value })),
        },
    ],
};
