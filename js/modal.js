const FOCUSABLE = 'input:not([type="hidden"]), select, textarea, button, [href], summary';

let returnFocusTo = null;

/** Everything outside the dialog; made inert so that Tab and screen readers stay inside it. */
function pageContent() {
    return document.querySelectorAll('.notepad, #searchDialog');
}

function isUsable(el) {
    return !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0;
}

/** Show a modal dialog and move keyboard focus into it. */
export function openModal(dialog) {
    returnFocusTo = document.activeElement;
    dialog.hidden = false;
    for (const el of pageContent()) el.inert = true;

    const controls = [...dialog.querySelectorAll(FOCUSABLE)].filter(isUsable);
    const first = controls.find((el) => !el.classList.contains('close-btn')) || controls[0];
    if (first) first.focus();
}

/** Hide a modal dialog and give focus back to where it was. */
export function closeModal(dialog) {
    dialog.hidden = true;
    for (const el of pageContent()) el.inert = false;

    const target = returnFocusTo;
    returnFocusTo = null;
    if (target && target !== document.body && target.isConnected && isUsable(target)) {
        target.focus();
    } else {
        document.querySelector('#editor:not([hidden]), #waEditor:not([hidden])')?.focus();
    }
}
