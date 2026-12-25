const BLOCKS = 'p, div, h1, h2, h3, ul, ol, li, blockquote, pre';

/**
 * Text of the document editor with one line per block, and where each piece of it is on the page.
 * @param {HTMLElement} root
 */
export function indexEditorText(root) {
    const segments = [];
    let text = '';
    const endLine = () => {
        if (text && !text.endsWith('\n')) text += '\n';
    };
    const add = (node, value) => {
        segments.push({ node, start: text.length, end: text.length + value.length });
        text += value;
    };
    const visit = (parent) => {
        for (const node of parent.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                if (node.nodeValue) add(node, node.nodeValue);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                const isBlock = node.matches(BLOCKS);
                if (isBlock || node.tagName === 'HR') endLine();
                if (node.tagName === 'BR') add(node, '\n');
                else if (node.tagName === 'HR') add(node, '---\n');
                else visit(node);
                if (isBlock) endLine();
            }
        }
    };
    visit(root);
    return { text, segments };
}

/** Where a selection point falls in the indexed text. */
export function offsetOfPoint({ text, segments }, container, offset) {
    const point = document.createRange();
    point.setStart(container, offset);
    for (const { node, start } of segments) {
        if (node === container) return start + offset;
        const index = [].indexOf.call(node.parentNode.childNodes, node);
        if (point.comparePoint(node.parentNode, index) >= 0) return start;
    }
    return text.length;
}

/** The page range for part of the indexed text. */
export function createRangeForOffsets(segments, startOffset, endOffset) {
    const textOnly = segments.filter((s) => s.node.nodeType === Node.TEXT_NODE);
    const first = textOnly.find((s) => startOffset < s.end);
    const last = textOnly.findLast((s) => endOffset > s.start);
    if (!first || !last || first.start > last.start) return null;
    const range = document.createRange();
    range.setStart(first.node, Math.max(0, startOffset - first.start));
    range.setEnd(last.node, Math.min(last.end, endOffset) - last.start);
    return range;
}

/** Replace a range as if it was typed, so undo and the surrounding formatting are kept. */
export function replaceRangeText(editor, range, replacement) {
    const sel = window.getSelection();
    editor.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(range);
    if (replacement) document.execCommand('insertText', false, replacement);
    else document.execCommand('delete');
}
