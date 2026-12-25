/** Headers for every page and API reply. vercel.mjs gives the same ones to the static files on Vercel. */
export function buildSecurityHeaders(authOrigin) {
    return {
        // Browsers ignore this one on plain http, so it does not affect local use
        'Strict-Transport-Security': 'max-age=31536000',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
        'Content-Security-Policy': [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            // Text color, size and alignment in notes are style attributes; sanitizeRichHtml limits what they hold
            "style-src-attr 'unsafe-inline'",
            // Profile pictures may come from Google, GitHub or a pasted address
            "img-src 'self' data: blob: https: http:",
            `connect-src 'self' ${authOrigin}`,
            "object-src 'none'",
            "base-uri 'none'",
            `form-action 'self' ${authOrigin}`,
            "frame-ancestors 'none'",
        ].join('; '),
    };
}
