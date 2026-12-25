import { richToPlainText } from './rich-format.js';

/**
 * Compute word, character, and line counts for editor text.
 * @param {string} text
 * @returns {{ words: number, characters: number, lines: number }}
 */
export function computeStats(text) {
    const trimmed = text.trim();
    return {
        words: trimmed ? trimmed.split(/\s+/).length : 0,
        characters: text.length,
        lines: text.length === 0 ? 1 : text.split('\n').length,
    };
}

/**
 * Compute 1-based line and column numbers from a selection index.
 * @param {string} text
 * @param {number} position
 * @returns {{ line: number, column: number }}
 */
export function getCursorPosition(text, position) {
    const before = text.slice(0, Math.max(0, position || 0));
    const lines = before.split('\n');
    return {
        line: lines.length,
        column: lines[lines.length - 1].length + 1,
    };
}

/**
 * Convert text according to the given case mode.
 * @param {string} target
 * @param {'sentence'|'lower'|'upper'|'capitalized'} mode
 * @returns {string}
 */
export function convertTextCase(target, mode) {
    switch (mode) {
        case 'lower':
            return target.toLowerCase();
        case 'upper':
            return target.toUpperCase();
        case 'sentence':
            return target
                .toLowerCase()
                .replace(/(^|[.!?]\s+|\n\s*)(\p{L})/gu, (_, prefix, ch) => prefix + ch.toUpperCase());
        case 'capitalized':
            return target
                .toLowerCase()
                .replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_, prefix, ch) => prefix + ch.toUpperCase());
        default:
            return target;
    }
}

/**
 * Escape RegExp metacharacters in literal search queries.
 * @param {string} value
 * @returns {string}
 */
export function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a safe RegExp for literal search with case and whole-word options.
 * @param {string} term
 * @param {{ matchCase?: boolean, wholeWord?: boolean, global?: boolean }} [options]
 * @returns {RegExp|null}
 */
export function buildSearchRegex(term, { matchCase = false, wholeWord = false, global = true } = {}) {
    if (!term) return null;

    let pattern = escapeRegExp(term);
    if (wholeWord) {
        const startBoundary = /^\w/.test(term) ? '\\b' : '';
        const endBoundary = /\w$/.test(term) ? '\\b' : '';
        pattern = `${startBoundary}${pattern}${endBoundary}`;
    }

    const flags = (global ? 'g' : '') + (matchCase ? '' : 'i');
    return new RegExp(pattern, flags);
}

/**
 * Find all non-empty match ranges in text.
 * @param {string} text
 * @param {string} term
 * @param {{ matchCase?: boolean, wholeWord?: boolean }} [options]
 * @returns {Array<{ start: number, end: number }>}
 */
export function findMatches(text, term, options = {}) {
    const regex = buildSearchRegex(term, { ...options, global: true });
    if (!regex) return [];

    const matches = [];
    let match;

    while ((match = regex.exec(text)) !== null) {
        if (match[0].length === 0) {
            regex.lastIndex += 1;
            continue;
        }
        matches.push({
            start: match.index,
            end: match.index + match[0].length,
        });
    }

    return matches;
}

/**
 * Replace all occurrences using a literal replacement string (ignoring $-patterns).
 * @param {string} text
 * @param {RegExp} regex
 * @param {string} replacement
 * @returns {string}
 */
export function replaceAllLiteral(text, regex, replacement) {
    return text.replace(regex, () => replacement);
}

/**
 * Create a safe .txt filename from a note title.
 * @param {string} title
 * @returns {string}
 */
export function sanitizeFilename(title) {
    const cleaned = (title || '')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .replace(/\s+/g, ' ');
    const base = cleaned || 'document';
    return /\.[a-z0-9]+$/i.test(base) ? base : `${base}.txt`;
}

/**
 * Return a short single-line preview snippet of note content.
 * @param {string} content
 * @param {number} [maxLength=48]
 * @returns {string}
 */
export function getNotePreview(content, maxLength = 48) {
    const singleLine = richToPlainText(content || '').replace(/\s+/g, ' ').trim();
    if (!singleLine) return 'Empty note';
    return singleLine.length > maxLength ? `${singleLine.slice(0, maxLength - 1)}…` : singleLine;
}
