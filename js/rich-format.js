export const RICH_DOC_PREFIX = '<!--rich-doc-->';

// Longest note that can be shared: the server cleans its HTML on every visit
export const MAX_SHARED_CHARS = 1_000_000;

const ALLOWED_TAGS = new Set([
    'p', 'div', 'br', 'h1', 'h2', 'h3',
    'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
    'mark', 'span', 'font', 'ul', 'ol', 'li',
    'blockquote', 'pre', 'code', 'a', 'hr', 'sub', 'sup',
]);

const SAFE_STYLE_PROPS = new Set([
    'color',
    'background-color',
    'font-family',
    'font-size',
    'text-align',
    'text-decoration',
    'text-decoration-line',
    'font-weight',
    'font-style',
    'margin-left',
    'padding-left',
]);

const FORMATTING_TAG_RE = /<(?:h[1-3]|strong|b|em|i|u|s|strike|del|mark|span|font|ul|ol|li|blockquote|pre|code|a|hr|sub|sup)\b/i;
const FORMATTING_ATTR_RE = /<[^<>]*\s(?:style|align|href|color|face|size)=/i;

const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre']);

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function decodeBasicEntities(text) {
    return String(text || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&amp;/gi, '&');
}

// "Increase indent" makes a <blockquote> with this style; without it, it would turn into a quote
const INDENT_STYLE = 'margin: 0 0 0 40px; border: none; padding: 0px';
const isIndent = (tag, style) => tag === 'blockquote' && /^\s*margin:\s*0(?:px)? 0(?:px)? 0(?:px)? 40px\s*;/i.test(style || '');

function sanitizeStyle(rawStyle) {
    if (!rawStyle) return '';
    const kept = [];
    for (const part of rawStyle.split(';')) {
        const colon = part.indexOf(':');
        if (colon === -1) continue;
        const prop = part.slice(0, colon).trim().toLowerCase();
        const val = part.slice(colon + 1).trim();
        if (!SAFE_STYLE_PROPS.has(prop) || !val) continue;
        if (/url\s*\(|expression\s*\(|javascript:|vbscript:|[<>]/i.test(val)) continue;
        kept.push(`${prop}: ${val}`);
    }
    return kept.join('; ');
}

function parseAttributes(attrText) {
    const attrs = new Map();
    const re = /([a-zA-Z0-9-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m;
    while ((m = re.exec(attrText)) !== null) {
        const name = m[1].toLowerCase();
        const val = m[2] ?? m[3] ?? m[4] ?? '';
        attrs.set(name, decodeBasicEntities(val));
    }
    return attrs;
}

/** Remove comments. Text after one that never ends is kept. */
function stripComments(html) {
    let out = '';
    let pos = 0;
    let start;
    while ((start = html.indexOf('<!--', pos)) !== -1) {
        const end = html.indexOf('-->', start + 4);
        if (end === -1) break;
        out += html.slice(pos, start);
        pos = end + 3;
    }
    return out + html.slice(pos);
}

/**
 * Remove these elements together with everything inside them.
 * The next ">" and the next closing tags are remembered instead of searched again for every tag:
 * a search per tag would let a small crafted note keep the server busy for minutes.
 */
function stripWithContent(html) {
    const openRe = /<(script|style|title|iframe|object|embed|svg|math)\b/gi;
    const nextClose = new Map(); // tag -> where its next closing tag starts, Infinity when there is none
    let nextGt = -1;
    let out = '';
    let pos = 0;
    let open;
    while ((open = openRe.exec(html)) !== null) {
        if (nextGt < openRe.lastIndex) {
            nextGt = html.indexOf('>', openRe.lastIndex);
            if (nextGt === -1) break;
        }
        const tag = open[1].toLowerCase();
        if ((nextClose.get(tag) ?? -1) <= nextGt) {
            const closeRe = new RegExp(`</${tag}>`, 'gi');
            closeRe.lastIndex = nextGt + 1;
            nextClose.set(tag, closeRe.exec(html)?.index ?? Infinity);
        }
        const close = nextClose.get(tag);
        if (close === Infinity) continue;
        out += html.slice(pos, open.index);
        pos = close + tag.length + 3;
        openRe.lastIndex = pos;
    }
    return out + html.slice(pos);
}

/**
 * Strictly allowlist-sanitize rich HTML (safe for both Node.js and browser).
 * Drops dangerous tags/attributes/URLs while preserving Word/Google Docs formatting.
 * Every "<" and ">" in the result belongs to a tag rebuilt here; any other one is escaped, so
 * removing one tag can never join the text around it into a new tag.
 */
export function sanitizeRichHtml(html) {
    const cleaned = stripWithContent(stripComments(String(html || '').replace(/\u0000/g, '')));

    // The (?!…) stops the engine from trying every shorter tag name when no ">" follows
    const tokenRe = /<[!?][^<>]*>|<(\/?)([a-z][a-z0-9:-]*)(?![a-z0-9:-])([^<>]*)>|[<>]/gi;
    return cleaned.replace(tokenRe, (token, slash, rawTag, rawAttrs) => {
        if (token === '<') return '&lt;';
        if (token === '>') return '&gt;';
        if (!rawTag) return '';
        const tag = rawTag.toLowerCase();
        if (!ALLOWED_TAGS.has(tag)) return '';
        if (slash) return `</${tag}>`;
        if (tag === 'br' || tag === 'hr') return `<${tag}>`;

        const attrs = parseAttributes(rawAttrs || '');
        const safeAttrs = [];

        if (attrs.has('style')) {
            const safeStyle = isIndent(tag, attrs.get('style')) ? INDENT_STYLE : sanitizeStyle(attrs.get('style'));
            if (safeStyle) safeAttrs.push(`style="${escapeHtml(safeStyle)}"`);
        }

        if (attrs.has('align')) {
            const align = attrs.get('align').trim().toLowerCase();
            if (/^(left|center|right|justify)$/.test(align)) {
                safeAttrs.push(`align="${align}"`);
            }
        }

        if (tag === 'ol' && /^\d{1,6}$/.test(attrs.get('start') || '')) {
            safeAttrs.push(`start="${attrs.get('start')}"`);
        }

        if (tag === 'a' && attrs.has('href')) {
            const href = attrs.get('href').trim();
            if (/^(?:https?:\/\/|mailto:)/i.test(href)) {
                safeAttrs.push(`href="${escapeHtml(href)}"`);
                safeAttrs.push('target="_blank"');
                safeAttrs.push('rel="noopener noreferrer"');
            }
        }

        if (tag === 'font') {
            if (attrs.has('color')) {
                const c = attrs.get('color').trim();
                if (/^#[0-9a-f]{3,8}$|^rgb\([\d,\s]+\)$/i.test(c)) {
                    safeAttrs.push(`color="${escapeHtml(c)}"`);
                }
            }
            if (attrs.has('face')) {
                const face = attrs.get('face').trim().replace(/["<>]/g, '');
                if (face) safeAttrs.push(`face="${escapeHtml(face)}"`);
            }
            if (attrs.has('size')) {
                const sz = attrs.get('size').trim();
                if (/^[1-7]$/.test(sz)) safeAttrs.push(`size="${sz}"`);
            }
        }

        return safeAttrs.length > 0 ? `<${tag} ${safeAttrs.join(' ')}>` : `<${tag}>`;
    });
}

export function isRichContent(content) {
    return typeof content === 'string' && content.startsWith(RICH_DOC_PREFIX);
}

export function plainTextToRichHtml(text) {
    const normalized = String(text || '').replace(/\r\n?/g, '\n');
    if (!normalized) return '<p><br></p>';
    return normalized
        .split('\n')
        .map((line) => (line ? `<p>${escapeHtml(line)}</p>` : '<p><br></p>'))
        .join('');
}

export function contentToEditorHtml(content) {
    if (isRichContent(content)) {
        const sanitized = sanitizeRichHtml(content.slice(RICH_DOC_PREFIX.length));
        return sanitized || '<p><br></p>';
    }
    return plainTextToRichHtml(content);
}

export function richToPlainText(content) {
    if (!isRichContent(content)) return String(content || '');
    const html = sanitizeRichHtml(content.slice(RICH_DOC_PREFIX.length));
    return htmlToPlainText(html);
}

/**
 * Text of sanitized HTML, one line per block. A <br> always ends a line; the edge of a block
 * only does so when the line has text, so the <br> that keeps an empty paragraph open counts once.
 */
export function htmlToPlainText(html) {
    let out = '';
    const endLine = () => {
        if (out && !out.endsWith('\n')) out += '\n';
    };
    for (const [token, , rawTag] of String(html || '').matchAll(/<(\/?)([a-z][a-z0-9]*)[^<>]*>|[^<>]+/gi)) {
        if (!rawTag) {
            out += decodeBasicEntities(token).replace(/\r\n?/g, '\n');
            continue;
        }
        const tag = rawTag.toLowerCase();
        if (tag === 'br') {
            out += '\n';
        } else if (tag === 'hr') {
            endLine();
            out += '---\n';
        } else if (BLOCK_TAGS.has(tag)) {
            endLine();
        }
    }
    return out.replace(/\n$/, '');
}

/** Line breaks in pasted HTML source are only spaces, but the editor would show them. */
export function sanitizePastedHtml(html) {
    return sanitizeRichHtml(html)
        .split(/(<pre\b[\s\S]*?<\/pre>)/i)
        .map((part, i) => (i % 2 ? part : part.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ')))
        .join('')
        .replace(/ *(<\/?(?:p|div|h[1-3]|ul|ol|li|blockquote|pre|hr)\b[^<>]*>) */gi, '$1')
        .trim();
}

export function editorHtmlToStoredContent(html) {
    // Browsers put a new list inside the paragraph; read back, that would add an empty line on both sides
    const sanitized = sanitizeRichHtml(html)
        .replace(/<p(?: [^<>]*)?>(<[uo]l\b)/g, '$1')
        .replace(/(<\/[uo]l>)<\/p>/g, '$1')
        .trim();
    if (!sanitized) return '';
    const plain = htmlToPlainText(sanitized);
    if (!plain && !/<hr\b/i.test(sanitized)) return '';
    if (!FORMATTING_TAG_RE.test(sanitized) && !FORMATTING_ATTR_RE.test(sanitized)) {
        return plain;
    }
    return `${RICH_DOC_PREFIX}${sanitized}`;
}

// Outermost sign first
const WHATSAPP_MARKS = [
    ['highlight', '=='],
    ['bold', '*'],
    ['italic', '_'],
    ['strike', '~'],
    ['code', '`'],
];

/** The text style inside a tag, starting from the style around it. */
function styleInside(tag, attrText, outer) {
    const style = { ...outer };
    if (/^(?:strong|b|h[1-3])$/.test(tag)) style.bold = true;
    else if (/^(?:em|i)$/.test(tag)) style.italic = true;
    else if (/^(?:s|strike|del)$/.test(tag)) style.strike = true;
    else if (tag === 'mark') style.highlight = true;
    else if (tag === 'code') style.code = true;

    for (const part of (parseAttributes(attrText).get('style') || '').split(';')) {
        const colon = part.indexOf(':');
        if (colon === -1) continue;
        const prop = part.slice(0, colon).trim().toLowerCase();
        const val = part.slice(colon + 1).trim().toLowerCase();
        if (prop === 'font-weight') style.bold = /^bold/.test(val) || Number(val) >= 600;
        else if (prop === 'font-style') style.italic = /^(?:italic|oblique)/.test(val);
        else if (prop.startsWith('text-decoration') && val.includes('line-through')) style.strike = true;
        else if (prop === 'background-color' && !BLOCK_TAGS.has(tag)) {
            const invisible =
                /^(?:transparent|inherit|initial|unset|white|#fff(?:fff)?|rgb\(255, ?255, ?255\)|rgba\(.*, ?0(?:\.0+)?\))$/;
            style.highlight = !invisible.test(val);
        }
    }
    return style;
}

/** Write one line of styled pieces with WhatsApp signs, keeping spaces outside the signs. */
function runsToWhatsApp(runs, depth = 0) {
    if (depth === WHATSAPP_MARKS.length) return runs.map((r) => r.text).join('');
    const [name, sign] = WHATSAPP_MARKS[depth];
    let out = '';
    for (let i = 0; i < runs.length; ) {
        const on = Boolean(runs[i].style[name]);
        let end = i;
        while (end < runs.length && Boolean(runs[end].style[name]) === on) end += 1;
        const inner = runsToWhatsApp(runs.slice(i, end), depth + 1);
        const core = inner.trim();
        if (on && core) {
            const lead = inner.length - inner.trimStart().length;
            out += inner.slice(0, lead) + sign + core + sign + inner.slice(lead + core.length);
        } else {
            out += inner;
        }
        i = end;
    }
    return out;
}

function inlineWhatsAppToHtml(lineText) {
    const tokenRegex =
        /(`[^`\n]+`|==(?!\s)[^\n]+?(?<!\s)==|\*(?!\s)[^\n*]+?(?<!\s)\*|_(?!\s)[^\n_]+?(?<!\s)_|~(?!\s)[^\n~]+?(?<!\s)~|https?:\/\/[^\s<>"']+)/g;
    let out = '';
    let lastIdx = 0;
    let match;

    while ((match = tokenRegex.exec(lineText)) !== null) {
        if (match.index > lastIdx) {
            out += escapeHtml(lineText.slice(lastIdx, match.index));
        }
        const token = match[0];
        if (token.startsWith('http://') || token.startsWith('https://')) {
            const safeUrl = escapeHtml(token);
            out += `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>`;
        } else {
            const inner = token.startsWith('==') ? token.slice(2, -2) : token.slice(1, -1);
            if (token.startsWith('==')) {
                out += `<mark style="background-color: #fef08a">${inlineWhatsAppToHtml(inner)}</mark>`;
            } else if (token.startsWith('`')) {
                out += `<code>${escapeHtml(inner)}</code>`;
            } else if (token.startsWith('*')) {
                out += `<strong>${inlineWhatsAppToHtml(inner)}</strong>`;
            } else if (token.startsWith('_')) {
                out += `<em>${inlineWhatsAppToHtml(inner)}</em>`;
            } else if (token.startsWith('~')) {
                out += `<s>${inlineWhatsAppToHtml(inner)}</s>`;
            }
        }
        lastIdx = match.index + token.length;
    }

    if (lastIdx < lineText.length) {
        out += escapeHtml(lineText.slice(lastIdx));
    }
    return out;
}

/**
 * Convert WhatsApp-formatted plain text into sanitized rich HTML for Document mode.
 */
export function whatsAppToRichHtml(text) {
    const normalized = String(text || '').replace(/\r\n?/g, '\n');
    if (!normalized) return '<p><br></p>';

    const lines = normalized.split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        if (line.trim().startsWith('```')) {
            const first = line.trim().slice(3);
            const codeLines = [];
            if (first && first.endsWith('```') && first.length > 3) {
                codeLines.push(first.slice(0, -3));
                i += 1;
            } else {
                if (first) codeLines.push(first);
                i += 1;
                while (i < lines.length && !lines[i].trim().endsWith('```')) {
                    codeLines.push(lines[i]);
                    i += 1;
                }
                if (i < lines.length) {
                    const closing = lines[i].trim();
                    if (closing.length > 3) codeLines.push(closing.slice(0, -3));
                    i += 1;
                }
            }
            blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
            continue;
        }

        if (/^\s*>\s?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                qLines.push(`<p>${inlineWhatsAppToHtml(lines[i].replace(/^\s*>\s?/, '')) || '<br>'}</p>`);
                i += 1;
            }
            blocks.push(`<blockquote>${qLines.join('')}</blockquote>`);
            continue;
        }

        if (/^\s*[-*]\s/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) {
                items.push(`<li>${inlineWhatsAppToHtml(lines[i].replace(/^\s*[-*]\s/, ''))}</li>`);
                i += 1;
            }
            blocks.push(`<ul>${items.join('')}</ul>`);
            continue;
        }

        if (/^\s*\d+\.\s/.test(line)) {
            const items = [];
            const first = Number.parseInt(line, 10);
            while (i < lines.length && /^\s*\d+\.\s/.test(lines[i])) {
                items.push(`<li>${inlineWhatsAppToHtml(lines[i].replace(/^\s*\d+\.\s/, ''))}</li>`);
                i += 1;
            }
            blocks.push(`<ol${first === 1 || first > 999999 ? '' : ` start="${first}"`}>${items.join('')}</ol>`);
            continue;
        }

        blocks.push(line ? `<p>${inlineWhatsAppToHtml(line)}</p>` : '<p><br></p>');
        i += 1;
    }

    return blocks.join('');
}

/**
 * Convert rich note HTML to WhatsApp-compatible formatting for Preview & Copy.
 */
export function richToWhatsApp(content) {
    if (!isRichContent(content)) return String(content || '');
    const html = sanitizeRichHtml(content.slice(RICH_DOC_PREFIX.length));

    const lines = [];
    const open = [];
    let runs = [];
    const current = () => open[open.length - 1] || { tag: '', style: {} };
    const inside = (tag) => open.some((el) => el.tag === tag);

    const endLine = () => {
        let prefix = '';
        for (const el of open) {
            if (el.quote) prefix += '> ';
            if (el.tag !== 'li') continue;
            prefix += el.marker;
            // Later lines of the same item are only indented
            el.marker = ' '.repeat(el.marker.length);
        }
        lines.push(prefix + runsToWhatsApp(runs));
        runs = [];
    };
    const endLineIfUsed = () => {
        if (runs.length > 0) endLine();
    };
    const close = () => {
        const el = open[open.length - 1];
        if (el.href) {
            const label = runsText(el.runs === runs ? runs.slice(el.from) : runs);
            if (label.trim() !== el.href) {
                runs.push({ text: label.trim() ? ` (${el.href})` : el.href, style: { ...el.style, code: false } });
            }
        }
        if (BLOCK_TAGS.has(el.tag)) endLineIfUsed();
        open.pop();
        if (el.tag === 'pre') lines.push(`${quotePrefix()}\`\`\``);
    };
    const quotePrefix = () => '> '.repeat(open.filter((el) => el.quote).length);

    for (const [token, slash, rawTag, attrText] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^<>]*)>|[^<>]+/gi)) {
        if (!rawTag) {
            // Space between list items or blocks is not text
            if (!token.trim() && token.includes('\n') && runs.length === 0 && !inside('pre')) continue;
            const { style } = current();
            decodeBasicEntities(token)
                .replace(/\r\n?/g, '\n')
                .split('\n')
                .forEach((text, i) => {
                    if (i > 0) endLine();
                    if (text) runs.push({ text, style: inside('pre') ? {} : style });
                });
            continue;
        }

        const tag = rawTag.toLowerCase();
        if (tag === 'br') {
            endLine();
        } else if (tag === 'hr') {
            endLineIfUsed();
            lines.push('---');
        } else if (slash) {
            if (!inside(tag)) continue;
            while (current().tag !== tag) close();
            close();
        } else {
            if (BLOCK_TAGS.has(tag)) endLineIfUsed();
            const el = { tag, style: styleInside(tag, attrText, current().style) };
            const attrs = parseAttributes(attrText);
            el.quote = tag === 'blockquote' && !isIndent(tag, attrs.get('style'));
            if (tag === 'ol') el.next = Number(attrs.get('start') || 1);
            if (tag === 'li') {
                const list = open.findLast((o) => o.tag === 'ol' || o.tag === 'ul');
                el.marker = list?.tag === 'ol' ? `${list.next++}. ` : '- ';
            }
            if (tag === 'a' && attrs.has('href')) {
                el.href = attrs.get('href');
                el.runs = runs;
                el.from = runs.length;
            }
            if (tag === 'pre') lines.push(`${quotePrefix()}\`\`\``);
            open.push(el);
        }
    }
    while (open.length > 0) close();
    endLineIfUsed();
    return lines.join('\n');
}

function runsText(runs) {
    return runs.map((r) => r.text).join('');
}

/**
 * Build a standalone Word-compatible (.doc) HTML document.
 */
export function richToWordDocHtml(title, content) {
    const safeTitle = escapeHtml(title || 'Document');
    const bodyHtml = isRichContent(content)
        ? sanitizeRichHtml(content.slice(RICH_DOC_PREFIX.length))
        : plainTextToRichHtml(content);

    return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<title>${safeTitle}</title>
<style>
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #111827; margin: 1in; }
  h1 { font-size: 20pt; margin: 0 0 10pt; }
  h2 { font-size: 15pt; margin: 12pt 0 6pt; }
  h3 { font-size: 12.5pt; margin: 10pt 0 4pt; }
  blockquote { border-left: 3pt solid #3b82f6; padding-left: 10pt; color: #4b5563; margin: 8pt 0; }
  pre, code { font-family: Consolas, monospace; background: #f3f4f6; }
  pre { padding: 8pt; }
</style>
</head>
<body>
<h1>${safeTitle}</h1>
${bodyHtml}
</body>
</html>`;
}
