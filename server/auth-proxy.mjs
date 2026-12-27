/**
 * Passes sign-in requests on to Neon Auth, so that the login cookie belongs to the app's own address.
 * Safari, and so every iPhone, refuses cookies from other sites such as neon.tech.
 */

/** Everything the app asks the sign-in service. Nothing else is passed on. */
const ROUTES = new Set([
    'GET get-session',
    'GET token',
    'POST sign-in/email',
    'POST sign-in/social',
    'POST sign-up/email',
    'POST sign-out',
    'POST update-user',
    'POST change-password',
    'POST email-otp/send-verification-otp',
    'POST email-otp/reset-password',
]);
const COOKIE_PREFIX = '__Secure-neon-auth';
const REQUEST_HEADERS = ['user-agent', 'x-neon-client-info'];
// Not content-encoding or content-length: fetch has already unpacked the reply
const RESPONSE_HEADERS = ['content-type', 'retry-after', 'x-retry-after', 'set-auth-jwt', 'set-auth-token'];

export const isAuthRoute = (method, name) => ROUTES.has(`${method} ${name}`);

/** Routes where someone could try out passwords or codes, or have emails sent. */
export const isGuessableRoute = (name) => /^(?:sign-in|sign-up|email-otp|change-password)(?:\/|$)/.test(name);

/** Only the login cookies; values stay exactly as they are, because they are signed. */
function pickAuthCookies(header = '') {
    return header
        .split(';')
        .map((part) => part.trim())
        .filter((part) => part.startsWith(COOKIE_PREFIX))
        .join('; ');
}

/** Turn a cookie meant for other sites into one that belongs to this address only. */
export function toOwnCookie(setCookie) {
    const kept = setCookie
        .split(';')
        .map((part) => part.trim())
        .filter((part, i) => i === 0 || !/^(?:partitioned|domain|samesite)(?:=|$)/i.test(part));
    return [...kept, 'SameSite=Lax'].join('; ');
}

/**
 * @param {object} params
 * @param {string} params.name route below /api/auth/
 * @param {string} params.search query string with its "?"; Google and GitHub sign-in ends with a code in it
 * @param {string} params.origin address of the app; the sign-in service checks it against its trusted domains
 * @param {object} [params.body]
 */
export async function forwardAuthRequest({ authBaseUrl, method, name, search, origin, headers, body }) {
    const sent = { origin };
    for (const header of REQUEST_HEADERS) if (headers[header]) sent[header] = headers[header];
    const cookie = pickAuthCookies(headers.cookie);
    if (cookie) sent.cookie = cookie;
    if (body) sent['content-type'] = 'application/json';

    const reply = await fetch(`${authBaseUrl}/${name}${search}`, {
        method,
        headers: sent,
        body: body && JSON.stringify(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(20_000),
    });

    const received = { 'Cache-Control': 'no-store' };
    for (const header of RESPONSE_HEADERS) {
        const value = reply.headers.get(header);
        if (value) received[header] = value;
    }
    const cookies = reply.headers.getSetCookie().map(toOwnCookie);
    if (cookies.length > 0) received['Set-Cookie'] = cookies;
    return { status: reply.status, headers: received, body: Buffer.from(await reply.arrayBuffer()) };
}
