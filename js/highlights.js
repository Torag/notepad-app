/**
 * Finds the parts of a message that are worth spotting and marks them in the preview.
 */

// ==text== is only meant for this app, so it is removed when a note leaves it. Code is left alone.
const MARKER_OR_CODE = /```[\s\S]*?```|`[^`\n]+`|==(?!\s)([^\n]+?)(?<!\s)==/g;

/** Remove the ==highlight== signs, which WhatsApp would show as plain characters. */
export function stripHighlightMarkers(text) {
    return text.replace(MARKER_OR_CODE, (match, inner) => (inner === undefined ? match : inner));
}

const START = '(?<![\\p{L}\\p{M}\\p{N}])';
const END = '(?![\\p{L}\\p{M}\\p{N}])';
const MONTHS =
    'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|' +
    'জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর';
const DAYS =
    'monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|yesterday|' +
    'সোমবার|মঙ্গলবার|বুধবার|বৃহস্পতিবার|শুক্রবার|শনিবার|রবিবার|আজ|আজকে|আগামীকাল|গতকাল';
const CURRENCY_BEFORE = '[৳$€£₹]|(?:tk\\.?|bdt|usd|rs\\.?)(?=\\s?\\p{Nd})';
const UNIT_AFTER = '%|৳|(?:taka|tk|bdt|usd|k|lakh|crore|kg|km|টাকা|হাজার|লাখ|লক্ষ|কোটি|কেজি|টি|টা|জন)' + END;

// \p{Nd} matches both 0-9 and ০-৯. Checked in this order; the first match keeps its text.
const PATTERNS = {
    date: [
        `${START}\\p{Nd}{1,4}([-/.])\\p{Nd}{1,2}\\1\\p{Nd}{1,4}${END}`,
        `${START}\\p{Nd}{1,2}(?:st|nd|rd|th)?\\s(?:${MONTHS})(?:,?\\s\\p{Nd}{4})?${END}`,
        `${START}(?:${MONTHS})\\s\\p{Nd}{1,2}(?:st|nd|rd|th)?(?:,?\\s\\p{Nd}{4})?${END}`,
        `${START}\\p{Nd}{1,2}[:.]\\p{Nd}{2}\\s?[ap]\\.?m${END}`,
        `${START}\\p{Nd}{1,2}\\s?[ap]\\.?m${END}`,
        `${START}\\p{Nd}{1,2}:\\p{Nd}{2}${END}`,
        `${START}(?:${DAYS})${END}`,
    ],
    contact: [
        `${START}[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+`,
        `(?<![\\p{L}\\p{M}\\p{N}+])\\+?\\p{Nd}(?:[ -]?\\p{Nd}){8,14}${END}`,
    ],
    number: [
        `${START}(?:(?:${CURRENCY_BEFORE})\\s?)?\\p{Nd}+(?:[.,]\\p{Nd}+)*(?:\\s?(?:${UNIT_AFTER})|${END})`,
    ],
};

const COMPILED = Object.fromEntries(
    Object.entries(PATTERNS).map(([kind, list]) => [kind, list.map((source) => new RegExp(source, 'giu'))])
);

/** Split "sale, due date" into a clean list of words and phrases. */
export function parseWords(value) {
    const words = (value || '')
        .split(/[,،\n]/)
        .map((w) => w.trim().normalize('NFC'))
        .filter(Boolean);
    return [...new Set(words)].slice(0, 50);
}

/**
 * @param {string} text
 * @param {{ words?: string[], date?: boolean, contact?: boolean, number?: boolean }} options
 * @returns {Array<{ start: number, end: number, kind: string }>} in order, never overlapping
 */
export function findHighlights(text, { words = [], ...kinds } = {}) {
    const found = [];
    const add = (regex, kind) => {
        for (const match of text.matchAll(regex)) {
            const start = match.index;
            const end = start + match[0].length;
            if (end > start && !found.some((f) => start < f.end && end > f.start)) {
                found.push({ start, end, kind });
            }
        }
    };

    if (words.length > 0) {
        // Longest first, so that "due date" wins over "due"
        const list = [...words]
            .sort((a, b) => b.length - a.length)
            .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        add(new RegExp(list.join('|'), 'giu'), 'word');
    }
    for (const kind of ['date', 'contact', 'number']) {
        if (kinds[kind]) for (const regex of COMPILED[kind]) add(regex, kind);
    }
    return found.sort((a, b) => a.start - b.start);
}

/** Mark the findings inside an already rendered message. Text only; nothing is parsed as HTML. */
export function highlightFindings(container, options) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    for (const node of nodes) {
        const parent = node.parentElement;
        if (parent.closest('.wa-highlight, .preview-empty')) continue;
        // In links and code only the user's own words are marked
        const matches = findHighlights(node.data, parent.closest('a, code') ? { words: options.words } : options);
        if (matches.length === 0) continue;

        const fragment = document.createDocumentFragment();
        let cursor = 0;
        for (const { start, end, kind } of matches) {
            fragment.append(node.data.slice(cursor, start));
            const mark = document.createElement('mark');
            mark.className = 'wa-highlight';
            mark.dataset.kind = kind;
            mark.textContent = node.data.slice(start, end);
            fragment.append(mark);
            cursor = end;
        }
        fragment.append(node.data.slice(cursor));
        node.replaceWith(fragment);
    }
}
