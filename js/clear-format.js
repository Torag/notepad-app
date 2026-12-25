import { createRangeForOffsets, indexEditorText, offsetOfPoint } from './editor-index.js';

const BLOCKS = 'p, div, h1, h2, h3, ul, ol, li, blockquote, pre';
const isElement = (node) => node.nodeType === Node.ELEMENT_NODE;
const isBlock = (node) => isElement(node) && node.matches(BLOCKS);

/** Move a node out of its parent; what comes before and after it stays in a copy of the parent. */
function splitOut(node) {
    const parent = node.parentNode;
    const after = parent.cloneNode(false);
    while (node.nextSibling) after.append(node.nextSibling);
    parent.after(node, after);
    for (const part of [parent, after]) if (!part.hasChildNodes()) part.remove();
}

function clearInline(root, text) {
    let node = text;
    while (node.parentNode !== root && !isBlock(node.parentNode)) {
        const parent = node.parentNode;
        splitOut(node);
        if (parent.tagName !== 'A') continue;
        const link = parent.cloneNode(false);
        link.removeAttribute('style');
        node.replaceWith(link);
        link.append(node);
        node = link;
    }
    if (node.tagName !== 'A') return;
    const isSameLink = (other) => other?.tagName === 'A' && other.cloneNode(false).isEqualNode(node.cloneNode(false));
    if (isSameLink(node.nextSibling)) {
        node.append(...node.nextSibling.childNodes);
        node.nextSibling.remove();
    }
    if (isSameLink(node.previousSibling)) {
        node.prepend(...node.previousSibling.childNodes);
        node.previousSibling.remove();
    }
}

function clearBlock(block, isTouched) {
    block.removeAttribute('style');
    block.removeAttribute('align');
    if (!block.matches('h1, h2, h3, pre, blockquote')) return;

    const children = [...block.childNodes];
    if (children.some(isBlock)) {
        for (const child of children) if (isTouched(child)) splitOut(child);
        return;
    }
    const makeLine = () => document.createElement('p');
    const lines = [makeLine()];
    for (const child of children) {
        const parts = block.tagName === 'PRE' && child.nodeType === Node.TEXT_NODE ? child.nodeValue.split('\n') : [child];
        parts.forEach((part, i) => {
            if (i > 0) lines.push(makeLine());
            if (part) lines.at(-1).append(part);
        });
    }
    if (lines.length > 1 && !lines.at(-1).hasChildNodes()) lines.pop();
    for (const line of lines) if (!line.hasChildNodes()) line.append(document.createElement('br'));
    block.replaceWith(...lines);
}

/** Clear part of the indexed text. Lists and links stay. Lines that are only partly inside keep their type. */
function clearIn(root, from, to) {
    const inside = (s) => (from === to ? s.start === from : s.start < to && s.end > from);
    const before = root.innerHTML;

    for (const seg of indexEditorText(root).segments.filter(inside)) {
        if (seg.node.nodeType !== Node.TEXT_NODE) continue;
        let { node } = seg;
        if (to < seg.end) node.splitText(to - seg.start);
        if (from > seg.start) node = node.splitText(from - seg.start);
        clearInline(root, node);
    }
    root.normalize();
    const changed = root.innerHTML !== before;

    const { segments } = indexEditorText(root);
    const touched = segments.filter(inside);
    const isTouched = (node) => touched.some((s) => node.contains(s.node));
    const isCovered = (block) =>
        segments.every((s) => !block.contains(s.node) || (s.start >= from && (s.end <= to || s.node.nodeName === 'BR')));
    // The innermost block is a line; the blocks around it are cleared for the lines that are cleared
    const lineOf = (node) => {
        const block = (isElement(node) ? node : node.parentElement).closest(BLOCKS);
        return block && root.contains(block) && block !== root ? block : null;
    };
    const lines = [...new Set(touched.map((s) => lineOf(s.node)))].filter((l) => l && (!changed || isCovered(l)));
    for (const line of lines) {
        const inLine = segments.filter((s) => line.contains(s.node)).map((s) => s.node);
        const chain = [];
        for (let el = line; el && el !== root; el = el.parentElement) chain.push(el);
        for (const el of chain) if (el.isConnected || root.contains(el)) clearBlock(el, (n) => inLine.some((t) => n.contains(t)));
    }
}

/**
 * "Clear formatting" for the document editor. It works on a copy of the content, so undo can put the
 * original nodes back and the browser's own undo steps from before still fit them.
 * @param {HTMLElement} editor
 */
export function createFormatCleaner(editor) {
    const done = [];
    const undone = [];

    function swap(nodes, [start, end]) {
        editor.replaceChildren(...nodes);
        const indexed = indexEditorText(editor);
        let range = start < end ? createRangeForOffsets(indexed.segments, start, end) : null;
        if (!range) {
            const seg = indexed.segments.find((s) =>
                s.node.nodeType === Node.TEXT_NODE ? start >= s.start && start <= s.end : start === s.start
            );
            range = document.createRange();
            if (!seg) range.selectNodeContents(editor);
            else if (seg.node.nodeType === Node.TEXT_NODE) range.setStart(seg.node, start - seg.start);
            else range.setStartBefore(seg.node);
            range.collapse(true);
        }
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    // Only when nothing else was changed since; otherwise it is the browser's turn
    const isShowing = (nodes, html) => editor.firstChild === nodes[0] && editor.innerHTML === html;

    return {
        /** Clear the selection, or the current line when nothing is selected. */
        clear(range) {
            const indexed = indexEditorText(editor);
            const start = offsetOfPoint(indexed, range.startContainer, range.startOffset);
            const end = offsetOfPoint(indexed, range.endContainer, range.endOffset);
            let from = start;
            let to = end;
            if (range.collapsed) {
                from = indexed.text.slice(0, start).lastIndexOf('\n') + 1;
                to = indexed.text.indexOf('\n', start);
                if (to === -1) to = indexed.text.length;
            }
            const beforeHtml = editor.innerHTML;
            const copy = editor.cloneNode(true);
            clearIn(copy, from, to);
            const afterHtml = copy.innerHTML;
            if (afterHtml === beforeHtml) return false;
            const step = {
                before: [...editor.childNodes],
                after: [...copy.childNodes],
                beforeHtml,
                afterHtml,
                selection: [start, end],
            };
            swap(step.after, step.selection);
            done.push(step);
            undone.length = 0;
            return true;
        },
        undo() {
            const step = done.at(-1);
            if (!step || !isShowing(step.after, step.afterHtml)) return false;
            swap(step.before, step.selection);
            undone.push(done.pop());
            return true;
        },
        redo() {
            const step = undone.at(-1);
            if (!step || !isShowing(step.before, step.beforeHtml)) return false;
            swap(step.after, step.selection);
            done.push(undone.pop());
            return true;
        },
    };
}
