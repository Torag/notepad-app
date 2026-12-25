const INLINE_MARKERS = {
    bold: '*',
    italic: '_',
    strike: '~',
    mono: '`',
    highlight: '==',
};

function toggleInlineFormat(text, start, end, marker) {
    const selected = text.slice(start, end);
    if (!selected) {
        const markerToInsert = marker;
        return {
            text: text.slice(0, start) + markerToInsert + markerToInsert + text.slice(end),
            selectionStart: start + markerToInsert.length,
            selectionEnd: start + markerToInsert.length,
        };
    }

    // For multi-line monospace selection, use fenced ``` block
    const useBlockCode = marker === '`' && selected.includes('\n');
    const openMarker = useBlockCode ? '```\n' : marker;
    const closeMarker = useBlockCode ? '\n```' : marker;

    // Check if selection itself is wrapped (trimming outer whitespace)
    const leadMatch = selected.match(/^\s*/);
    const trailMatch = selected.match(/\s*$/);
    const lead = leadMatch ? leadMatch[0] : '';
    const trail = trailMatch ? trailMatch[0] : '';
    const core = selected.slice(lead.length, selected.length - trail.length);

    if (!core) {
        return {
            text: text.slice(0, start) + openMarker + closeMarker + text.slice(end),
            selectionStart: start + openMarker.length,
            selectionEnd: start + openMarker.length,
        };
    }

    // Unwrap if wrapped inside selection
    if (
        useBlockCode &&
        core.startsWith('```') &&
        core.endsWith('```') &&
        core.length > 6
    ) {
        const inner = core.slice(3, -3).replace(/^\n|\n$/g, '');
        const replacement = lead + inner + trail;
        return {
            text: text.slice(0, start) + replacement + text.slice(end),
            selectionStart: start + lead.length,
            selectionEnd: start + lead.length + inner.length,
        };
    }

    if (
        !useBlockCode &&
        core.startsWith(marker) &&
        core.endsWith(marker) &&
        core.length > marker.length * 2
    ) {
        const inner = core.slice(marker.length, -marker.length);
        const replacement = lead + inner + trail;
        return {
            text: text.slice(0, start) + replacement + text.slice(end),
            selectionStart: start + lead.length,
            selectionEnd: start + lead.length + inner.length,
        };
    }

    // Unwrap if markers sit immediately outside selection
    if (
        !useBlockCode &&
        start >= marker.length &&
        text.slice(start - marker.length, start) === marker &&
        text.slice(end, end + marker.length) === marker
    ) {
        return {
            text:
                text.slice(0, start - marker.length) +
                selected +
                text.slice(end + marker.length),
            selectionStart: start - marker.length,
            selectionEnd: end - marker.length,
        };
    }

    const wrapped = lead + openMarker + core + closeMarker + trail;
    return {
        text: text.slice(0, start) + wrapped + text.slice(end),
        selectionStart: start + lead.length,
        selectionEnd: start + lead.length + openMarker.length + core.length + closeMarker.length,
    };
}

function toggleLineFormat(text, start, end, mode) {
    const blockStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    let blockEnd = text.indexOf('\n', end);
    if (blockEnd === -1) blockEnd = text.length;
    if (end > start && text[end - 1] === '\n') {
        blockEnd = end - 1;
    }

    const block = text.slice(blockStart, blockEnd);
    const lines = block.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const targetLines = nonEmpty.length > 0 ? nonEmpty : lines;

    let updatedLines;
    if (mode === 'bullet') {
        const allBulleted = targetLines.every((l) => /^\s*[-*]\s/.test(l));
        updatedLines = lines.map((line) => {
            if (nonEmpty.length > 0 && !line.trim()) return line;
            if (allBulleted) return line.replace(/^(\s*)[-*]\s/, '$1');
            const stripped = line.replace(/^(\s*)(?:[-*]|\d+\.|>)\s/, '$1');
            return `- ${stripped}`;
        });
    } else if (mode === 'numbered') {
        const allNumbered = targetLines.every((l) => /^\s*\d+\.\s/.test(l));
        let num = 1;
        updatedLines = lines.map((line) => {
            if (nonEmpty.length > 0 && !line.trim()) return line;
            if (allNumbered) return line.replace(/^(\s*)\d+\.\s/, '$1');
            const stripped = line.replace(/^(\s*)(?:[-*]|\d+\.|>)\s/, '$1');
            const out = `${num}. ${stripped}`;
            num += 1;
            return out;
        });
    } else if (mode === 'quote') {
        const allQuoted = targetLines.every((l) => /^\s*>\s/.test(l));
        updatedLines = lines.map((line) => {
            if (nonEmpty.length > 0 && !line.trim()) return line;
            if (allQuoted) return line.replace(/^(\s*)>\s/, '$1');
            return `> ${line}`;
        });
    } else {
        return { text, selectionStart: start, selectionEnd: end };
    }

    const updatedBlock = updatedLines.join('\n');
    return {
        text: text.slice(0, blockStart) + updatedBlock + text.slice(blockEnd),
        selectionStart: blockStart,
        selectionEnd: blockStart + updatedBlock.length,
    };
}

/**
 * Apply or toggle WhatsApp-style formatting on editor text.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {'bold'|'italic'|'strike'|'mono'|'highlight'|'numbered'|'bullet'|'quote'} format
 */
export function applyWhatsAppFormat(text, start, end, format) {
    if (format in INLINE_MARKERS) {
        return toggleInlineFormat(text, start, end, INLINE_MARKERS[format]);
    }
    return toggleLineFormat(text, start, end, format);
}

/** `mono`, ==highlight==, *bold*, _italic_, ~strike~ and web addresses. */
const INLINE_TOKENS =
    /(`[^`\n]+`|==(?!\s)[^\n]+?(?<!\s)==|\*(?!\s)[^\n*]+?(?<!\s)\*|_(?!\s)[^\n_]+?(?<!\s)_|~(?!\s)[^\n~]+?(?<!\s)~|https?:\/\/[^\s<>"']+)/g;

const LINE_PREFIXES = {
    bullet: /^\s*[-*]\s/,
    numbered: /^\s*\d+\.\s/,
    quote: /^\s*>\s/,
};

function addInlineFormats(found, text, start, end) {
    for (const match of text.matchAll(INLINE_TOKENS)) {
        const token = match[0];
        const from = match.index;
        const to = from + token.length;
        const inside = start === end ? start > from && start < to : start >= from && end <= to;
        if (!inside) continue;
        const format = Object.keys(INLINE_MARKERS).find((name) => token.startsWith(INLINE_MARKERS[name]));
        if (!format) return;
        found.add(format);
        if (format === 'mono') return;
        const size = INLINE_MARKERS[format].length;
        const inner = token.slice(size, -size);
        const clamp = (pos) => Math.min(Math.max(pos - from - size, 0), inner.length);
        addInlineFormats(found, inner, clamp(start), clamp(end));
        return;
    }
}

/**
 * Which formats apply at the cursor or to the whole selection.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @returns {Set<string>}
 */
export function getActiveWhatsAppFormats(text, start, end) {
    const found = new Set();
    const lineStart = text.slice(0, start).lastIndexOf('\n') + 1;
    const lastChar = end > start && text[end - 1] === '\n' ? end - 1 : end;
    const nextBreak = text.indexOf('\n', lastChar);
    const block = text.slice(lineStart, nextBreak === -1 ? text.length : nextBreak);

    const fencesBefore = text.slice(0, lineStart).split('\n').filter((line) => line.trim().startsWith('```')).length;
    if (fencesBefore % 2 === 1 || block.trim().startsWith('```')) return found.add('mono');

    const lines = block.split('\n').filter((line) => line.trim());
    for (const [format, prefix] of Object.entries(LINE_PREFIXES)) {
        if (lines.length > 0 && lines.every((line) => prefix.test(line))) found.add(format);
    }
    if (!block.includes('\n')) {
        const prefix = Object.values(LINE_PREFIXES).map((p) => block.match(p)?.[0].length ?? 0).find(Boolean) ?? 0;
        const offset = lineStart + prefix;
        addInlineFormats(found, block.slice(prefix), Math.max(0, start - offset), Math.max(0, lastChar - offset));
    }
    return found;
}

/**
 * Handle Enter inside bulleted, numbered, or quote lines.
 * Returns null if normal Enter behavior should proceed.
 * @param {string} text
 * @param {number} cursorPos
 */
export function handleListEnter(text, cursorPos) {
    const lineStart = text.lastIndexOf('\n', Math.max(0, cursorPos - 1)) + 1;
    const beforeCursor = text.slice(lineStart, cursorPos);

    const bulletMatch = beforeCursor.match(/^(\s*)([-*])\s(.*)$/);
    if (bulletMatch) {
        const [, indent, bullet, body] = bulletMatch;
        if (!body.trim()) {
            const nextText = text.slice(0, lineStart) + text.slice(cursorPos);
            return { text: nextText, cursor: lineStart };
        }
        const insert = `\n${indent}${bullet} `;
        return {
            text: text.slice(0, cursorPos) + insert + text.slice(cursorPos),
            cursor: cursorPos + insert.length,
        };
    }

    const numMatch = beforeCursor.match(/^(\s*)(\d+)\.\s(.*)$/);
    if (numMatch) {
        const [, indent, rawNum, body] = numMatch;
        if (!body.trim()) {
            const nextText = text.slice(0, lineStart) + text.slice(cursorPos);
            return { text: nextText, cursor: lineStart };
        }
        const insert = `\n${indent}${Number(rawNum) + 1}. `;
        return {
            text: text.slice(0, cursorPos) + insert + text.slice(cursorPos),
            cursor: cursorPos + insert.length,
        };
    }

    const quoteMatch = beforeCursor.match(/^(\s*)>\s(.*)$/);
    if (quoteMatch) {
        const [, indent, body] = quoteMatch;
        if (!body.trim()) {
            const nextText = text.slice(0, lineStart) + text.slice(cursorPos);
            return { text: nextText, cursor: lineStart };
        }
        const insert = `\n${indent}> `;
        return {
            text: text.slice(0, cursorPos) + insert + text.slice(cursorPos),
            cursor: cursorPos + insert.length,
        };
    }

    return null;
}

function appendFormattedInline(parent, lineText) {
    // Parse `mono`, ==highlight==, *bold*, _italic_, ~strike~, and https:// URLs safely with DOM nodes (no innerHTML)
    const tokenRegex = new RegExp(INLINE_TOKENS);
    let lastIdx = 0;
    let match;

    while ((match = tokenRegex.exec(lineText)) !== null) {
        if (match.index > lastIdx) {
            parent.appendChild(document.createTextNode(lineText.slice(lastIdx, match.index)));
        }

        const token = match[0];
        let el;

        if (token.startsWith('http://') || token.startsWith('https://')) {
            el = document.createElement('a');
            el.href = token;
            el.target = '_blank';
            el.rel = 'noopener noreferrer';
            el.textContent = token;
        } else {
            const inner = token.startsWith('==') ? token.slice(2, -2) : token.slice(1, -1);
            if (token.startsWith('==')) {
                el = document.createElement('mark');
                el.className = 'wa-highlight';
                el.dataset.kind = 'marker';
                appendFormattedInline(el, inner);
            } else if (token.startsWith('`')) {
                el = document.createElement('code');
                el.textContent = inner;
            } else if (token.startsWith('*')) {
                el = document.createElement('strong');
                appendFormattedInline(el, inner);
            } else if (token.startsWith('_')) {
                el = document.createElement('em');
                appendFormattedInline(el, inner);
            } else if (token.startsWith('~')) {
                el = document.createElement('del');
                appendFormattedInline(el, inner);
            }
        }

        if (el) parent.appendChild(el);
        lastIdx = match.index + token.length;
    }

    if (lastIdx < lineText.length) {
        parent.appendChild(document.createTextNode(lineText.slice(lastIdx)));
    }
}

/**
 * Safely render WhatsApp-formatted text into a container using DOM nodes only.
 * @param {HTMLElement} container
 * @param {string} text
 */
export function renderWhatsAppPreview(container, text) {
    const fragment = document.createDocumentFragment();
    if (!text) {
        const empty = document.createElement('p');
        empty.className = 'preview-empty';
        empty.textContent = 'Nothing to preview yet.';
        fragment.appendChild(empty);
        container.replaceChildren(fragment);
        return;
    }

    const lines = text.split('\n');
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // Fenced code block ```
        if (line.trim().startsWith('```')) {
            const firstLineContent = line.trim().slice(3);
            const codeLines = [];
            if (firstLineContent && firstLineContent.endsWith('```') && firstLineContent.length > 3) {
                codeLines.push(firstLineContent.slice(0, -3));
                i += 1;
            } else {
                if (firstLineContent) codeLines.push(firstLineContent);
                i += 1;
                while (i < lines.length && !lines[i].trim().endsWith('```')) {
                    codeLines.push(lines[i]);
                    i += 1;
                }
                if (i < lines.length) {
                    const closing = lines[i].trim();
                    if (closing.length > 3) {
                        codeLines.push(closing.slice(0, -3));
                    }
                    i += 1;
                }
            }
            const pre = document.createElement('pre');
            const code = document.createElement('code');
            code.textContent = codeLines.join('\n');
            pre.appendChild(code);
            fragment.appendChild(pre);
            continue;
        }

        // Blockquote >
        if (/^\s*>\s?/.test(line)) {
            const bq = document.createElement('blockquote');
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                const p = document.createElement('p');
                appendFormattedInline(p, lines[i].replace(/^\s*>\s?/, ''));
                bq.appendChild(p);
                i += 1;
            }
            fragment.appendChild(bq);
            continue;
        }

        // Bullet list - / *
        if (/^\s*[-*]\s/.test(line)) {
            const ul = document.createElement('ul');
            while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) {
                const li = document.createElement('li');
                appendFormattedInline(li, lines[i].replace(/^\s*[-*]\s/, ''));
                ul.appendChild(li);
                i += 1;
            }
            fragment.appendChild(ul);
            continue;
        }

        // Numbered list 1.
        if (/^\s*\d+\.\s/.test(line)) {
            const ol = document.createElement('ol');
            while (i < lines.length && /^\s*\d+\.\s/.test(lines[i])) {
                const li = document.createElement('li');
                appendFormattedInline(li, lines[i].replace(/^\s*\d+\.\s/, ''));
                ol.appendChild(li);
                i += 1;
            }
            fragment.appendChild(ol);
            continue;
        }

        if (!line.trim()) {
            const spacer = document.createElement('div');
            spacer.className = 'preview-spacer';
            fragment.appendChild(spacer);
            i += 1;
            continue;
        }

        const p = document.createElement('p');
        appendFormattedInline(p, line);
        fragment.appendChild(p);
        i += 1;
    }

    container.replaceChildren(fragment);
}
