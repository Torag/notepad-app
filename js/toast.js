/**
 * One short message at the bottom of the page, with an optional action such as Undo.
 * It stays while the pointer or keyboard focus is on it.
 */
export function createToast({ root, text, actionBtn, closeBtn }) {
    let timer = null;
    let remaining = 0;
    let current = null;

    function pause() {
        clearTimeout(timer);
        timer = null;
    }

    function resume() {
        pause();
        if (current && !root.matches(':hover') && !root.contains(document.activeElement)) {
            timer = setTimeout(hide, remaining);
        }
    }

    function hide() {
        pause();
        current = null;
        root.hidden = true;
    }

    function show({ message, actionLabel = '', onAction = null, kind = 'info', duration = 7000, tag = '' }) {
        current = { onAction, tag };
        remaining = duration;
        // Hidden first, so that a message replacing another one is animated and announced again
        root.hidden = true;
        root.dataset.kind = kind;
        text.textContent = message;
        actionBtn.textContent = actionLabel;
        actionBtn.hidden = !onAction;
        void root.offsetWidth;
        root.hidden = false;
        resume();
    }

    actionBtn.addEventListener('click', () => {
        const action = current?.onAction;
        hide();
        action?.();
    });
    closeBtn.addEventListener('click', hide);
    root.addEventListener('pointerenter', pause);
    root.addEventListener('pointerleave', resume);
    root.addEventListener('focusin', pause);
    root.addEventListener('focusout', () => setTimeout(resume));

    return {
        show,
        /** Hide the message, or only the one shown with this tag. */
        dismiss(tag = '') {
            if (current && (!tag || current.tag === tag)) hide();
        },
    };
}
