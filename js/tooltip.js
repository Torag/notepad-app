const SHOW_DELAY = 350;
const GAP = 8;

/**
 * Show the `title` of buttons as a styled tooltip. A shortcut or syntax in brackets at the end,
 * such as "Bold (Ctrl+B)", is shown as a key.
 */
export function initTooltips(selector) {
    const tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.setAttribute('aria-hidden', 'true');
    tip.hidden = true;
    document.body.appendChild(tip);

    let target = null;
    let savedTitle = '';
    let timer = null;

    function hide() {
        clearTimeout(timer);
        tip.hidden = true;
        // A click may have set a new title meanwhile; that one wins
        if (target && savedTitle && !target.title) target.title = savedTitle;
        target = null;
        savedTitle = '';
    }

    function place() {
        if (!target?.isConnected || target.getClientRects().length === 0) {
            hide();
            return;
        }
        const [, label, key] = savedTitle.match(/^(.*?)(?:\s\((.+)\))?$/s);
        tip.replaceChildren(document.createTextNode(label));
        if (key) {
            const kbd = document.createElement('kbd');
            kbd.textContent = key;
            tip.appendChild(kbd);
        }
        tip.hidden = false;
        const at = target.getBoundingClientRect();
        const box = tip.getBoundingClientRect();
        const left = Math.min(Math.max(GAP, at.left + (at.width - box.width) / 2), innerWidth - box.width - GAP);
        const below = at.bottom + GAP;
        const top = below + box.height > innerHeight - GAP ? at.top - box.height - GAP : below;
        tip.style.left = `${Math.round(left)}px`;
        tip.style.top = `${Math.round(top)}px`;
    }

    function show(el) {
        if (el === target) return;
        const wasOpen = !tip.hidden;
        hide();
        if (!el?.title || el.getAttribute('aria-expanded') === 'true') return;
        target = el;
        savedTitle = el.title;
        // The browser would show its own tooltip as well
        el.removeAttribute('title');
        timer = setTimeout(place, wasOpen ? 0 : SHOW_DELAY);
    }

    document.addEventListener('pointerover', (e) => {
        if (e.pointerType === 'touch') return;
        const el = e.target.closest(selector);
        if (el) show(el);
        else hide();
    });
    document.addEventListener('focusin', (e) => {
        const el = e.target.closest(selector);
        if (el && el.matches(':focus-visible') && el.matches('button')) show(el);
        else hide();
    });
    document.documentElement.addEventListener('pointerleave', hide);
    for (const type of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(type, hide, true);
}
