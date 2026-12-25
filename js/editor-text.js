/**
 * Replace the editor's text while keeping the browser's undo history, so Ctrl+Z works.
 * Only the part that differs is replaced. Keyboard focus stays where it was.
 * @param {HTMLTextAreaElement} editor
 * @param {string} nextText
 */
export function replaceEditorText(editor, nextText) {
    const current = editor.value;
    if (current === nextText) return;

    const shorter = Math.min(current.length, nextText.length);
    let start = 0;
    while (start < shorter && current[start] === nextText[start]) start += 1;
    let tail = 0;
    while (
        tail < shorter - start &&
        current[current.length - 1 - tail] === nextText[nextText.length - 1 - tail]
    ) {
        tail += 1;
    }
    // Never cut through an emoji or another character stored as two halves
    if (start > 0 && /[\uD800-\uDBFF]/.test(current[start - 1])) start -= 1;
    if (tail > 0 && /[\uDC00-\uDFFF]/.test(current[current.length - tail])) tail -= 1;

    const inserted = nextText.slice(start, nextText.length - tail);
    const previousFocus = document.activeElement;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, current.length - tail);
    try {
        // Deprecated, but still the only way to change a textarea without losing its undo history
        if (inserted) document.execCommand('insertText', false, inserted);
        else document.execCommand('delete');
    } catch {
        // Handled below
    }
    if (editor.value !== nextText) editor.value = nextText;

    if (previousFocus && previousFocus !== editor && previousFocus !== document.body) {
        previousFocus.focus({ preventScroll: true });
    }
}
