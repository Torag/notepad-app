export const STORAGE_KEYS = Object.freeze({
    LEGACY_CONTENT: 'notepad.content.v1',
    NOTES: 'notepad.notes.v1',
    TAGS: 'notepad.tags.v1',
    TODOS: 'notepad.todos.v1',
    PREFS: 'notepad.prefs.v1',
    FORMAT_MODE: 'notepad.formatMode.v1',
    PREVIEW_STYLE: 'notepad.previewStyle.v1',
    TEMPLATES: 'notepad.templates.v1',
    THEME: 'notepad.theme.v1',
    SIDEBAR: 'notepad.sidebar.v1',
    NEON_CONFIG: 'notepad.neonConfig.v1',
    NEON_USER_ID: 'notepad.neonUserId.v1',
});

/**
 * Safely read a string value from localStorage.
 * @param {string} key
 * @returns {string|null}
 */
export function storageGet(key) {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

/**
 * Safely write a string value to localStorage.
 * @param {string} key
 * @param {string} value
 * @returns {boolean}
 */
export function storageSet(key, value) {
    try {
        window.localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

/**
 * Safely remove a key from localStorage.
 * @param {string} key
 * @returns {boolean}
 */
export function storageRemove(key) {
    try {
        window.localStorage.removeItem(key);
        return true;
    } catch {
        return false;
    }
}

/**
 * Safely parse a JSON value from localStorage.
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
export function storageGetJSON(key, fallback) {
    const raw = storageGet(key);
    if (!raw) return fallback;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

/**
 * Safely serialize and write a JSON value to localStorage.
 * @param {string} key
 * @param {unknown} value
 * @returns {boolean}
 */
export function storageSetJSON(key, value) {
    try {
        return storageSet(key, JSON.stringify(value));
    } catch {
        return false;
    }
}

/**
 * Resolve the initial theme from storage or OS preference.
 * @returns {'light'|'dark'|'cmd'}
 */
export function resolveInitialTheme() {
    const saved = storageGet(STORAGE_KEYS.THEME);
    if (saved === 'dark' || saved === 'light' || saved === 'cmd') {
        return saved;
    }
    const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
}
