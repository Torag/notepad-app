/**
 * Small in-memory rate limiter (fixed window). Counts are per server process.
 */
export function createRateLimiter({ now = Date.now } = {}) {
    const windows = new Map();
    let nextCleanup = 0;

    return {
        /** Count one request. Returns 0 when allowed, otherwise the milliseconds left to wait. */
        hit(key, max, windowMs) {
            const time = now();
            if (time >= nextCleanup) {
                for (const [k, w] of windows) if (w.resetAt <= time) windows.delete(k);
                nextCleanup = time + 60_000;
            }
            let current = windows.get(key);
            if (!current || current.resetAt <= time) {
                current = { count: 0, resetAt: time + windowMs };
                windows.set(key, current);
            }
            current.count += 1;
            return current.count > max ? current.resetAt - time : 0;
        },
    };
}
