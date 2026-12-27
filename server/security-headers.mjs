/**
 * Headers for every page and API reply. vercel.json repeats them for the static files on Vercel, and has to be
 * plain JSON: deployments started by a push to GitHub refuse values that are worked out by code. A test compares the two.
 */
export const SECURITY_HEADERS = {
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
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ].join('; '),
};
