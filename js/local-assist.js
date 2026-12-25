/**
 * Rule-based note assistant. Runs without an AI service, in the browser and on the server.
 */

export const ASSIST_MODES = Object.freeze(['summarize', 'whatsapp', 'extract-tasks']);

const LIST_PREFIX = /^\s*(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s*)+/;
const TASK_CUES =
    /\b(?:todo|to-do|must|need to|needs to|have to|should|remember|don't forget|follow up|call|email|send|buy|pay|book|finish|submit|review|prepare|schedule|fix)\b|করতে হবে|লাগবে|কিনতে|পাঠাতে|মনে রাখ/i;
const STOP_WORDS = new Set(
    'the a an and or but if then of to in on at for with from by is are was were be been it this that these those as not we you i he she they our your will can has have had do does did so এবং ও এই যে করে হয় না থেকে জন্য একটি তার আমি আমরা'.split(
        ' '
    )
);

function splitSentences(text) {
    return text
        .split(/\n+|(?<=[.!?।])\s+/)
        .map((s) => s.replace(LIST_PREFIX, '').trim())
        .filter(Boolean);
}

function getWords(text) {
    return (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/** Pick the sentences that use the note's most frequent words, in their original order. */
function summarize(text, maxSentences = 3) {
    const sentences = splitSentences(text);
    if (sentences.length <= maxSentences) return sentences;

    const frequency = new Map();
    for (const word of getWords(text)) frequency.set(word, (frequency.get(word) || 0) + 1);

    return sentences
        .map((sentence, index) => {
            const unique = [...new Set(getWords(sentence))];
            const total = unique.reduce((sum, w) => sum + frequency.get(w) - 1, 0);
            // Dividing by the square root keeps long sentences from always winning
            return { sentence, index, score: total / Math.sqrt(unique.length || 1) };
        })
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, maxSentences)
        .sort((a, b) => a.index - b.index)
        .map((s) => s.sentence);
}

/** Prefer checklist items and lines that sound like a task; otherwise offer the list items or lines there are. */
function extractTasks(text) {
    const lines = text
        .split(/\r?\n/)
        .filter((l) => !/^\s*(?:[-*]\s*)?\[[xX]\]/.test(l))
        .flatMap((raw) => {
            const isListItem = LIST_PREFIX.test(raw);
            const parts = isListItem ? [raw.replace(LIST_PREFIX, '').trim()] : splitSentences(raw);
            return parts.map((line) => ({ isListItem, line }));
        })
        .filter(({ line }) => line.length >= 3 && line.length <= 200);

    const likely = lines.filter(({ line, isListItem }) => isListItem || TASK_CUES.test(line));
    return (likely.length > 0 ? likely : lines).slice(0, 8).map(({ line }) => line);
}

function formatForWhatsApp(text) {
    return text
        .split(/\r?\n/)
        .map((l, idx) => {
            const t = l.trim();
            if (idx === 0 && t && t.length < 80 && !/[.!?।]$/.test(t) && !/^[*_~`>-]/.test(t)) {
                return `*${t}*`;
            }
            return t;
        })
        .join('\n');
}

/**
 * @param {string} mode one of ASSIST_MODES
 * @param {string} text
 * @returns {{ result: string, todos: string[], engine: 'local' }}
 */
export function localAssist(mode, text) {
    const cleaned = (text || '').trim();
    if (!cleaned) return { result: '', todos: [], engine: 'local' };

    if (mode === 'extract-tasks') {
        const todos = extractTasks(cleaned);
        return { todos, result: todos.map((t) => `- ${t}`).join('\n'), engine: 'local' };
    }
    if (mode === 'whatsapp') {
        return { result: formatForWhatsApp(cleaned), todos: [], engine: 'local' };
    }
    return { result: summarize(cleaned).map((s) => `- ${s}`).join('\n'), todos: [], engine: 'local' };
}
