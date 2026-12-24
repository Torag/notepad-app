import { buildSearchRegex, findMatches, replaceAllLiteral } from './text-utils.js';

/**
 * Create and bind the Search & Replace dialog controller.
 * @param {object} params
 * @param {HTMLTextAreaElement} params.editor
 * @param {HTMLElement} params.backdrop
 * @param {object} params.elements
 * @param {() => void} params.onContentChange
 * @param {() => void} params.onCursorChange
 */
export function createSearchController({ editor, backdrop, elements, onContentChange, onCursorChange }) {
    const state = {
        matches: [],
        currentMatchIndex: -1,
        drag: {
            active: false,
            pointerId: null,
            offsetX: 0,
            offsetY: 0,
        },
    };

    function getOptions() {
        return {
            matchCase: elements.matchCase.checked,
            wholeWord: elements.wholeWord.checked,
        };
    }

    function syncBackdropScroll() {
        backdrop.scrollTop = editor.scrollTop;
        backdrop.scrollLeft = editor.scrollLeft;
    }

    function renderBackdropHighlights() {
        if (elements.dialog.hidden || !elements.searchInput.value || state.matches.length === 0) {
            backdrop.textContent = '';
            return null;
        }

        const text = editor.value;
        const fragment = document.createDocumentFragment();
        let cursor = 0;
        let activeMarkEl = null;

        state.matches.forEach((match, index) => {
            if (match.start > cursor) {
                fragment.appendChild(document.createTextNode(text.slice(cursor, match.start)));
            }
            const mark = document.createElement('mark');
            mark.textContent = text.slice(match.start, match.end);
            if (index === state.currentMatchIndex) {
                mark.className = 'match-current';
                activeMarkEl = mark;
            }
            fragment.appendChild(mark);
            cursor = match.end;
        });

        if (cursor < text.length) {
            fragment.appendChild(document.createTextNode(text.slice(cursor)));
        }

        backdrop.replaceChildren(fragment);
        syncBackdropScroll();
        return activeMarkEl;
    }

    function updateMatchInfo() {
        const term = elements.searchInput.value;
        if (!term) {
            elements.matchInfo.textContent = 'No results';
            return;
        }
        if (state.matches.length === 0) {
            elements.matchInfo.textContent = 'No matches';
            return;
        }
        const current = state.currentMatchIndex >= 0 ? state.currentMatchIndex + 1 : 0;
        elements.matchInfo.textContent = `${current} of ${state.matches.length}`;
    }

    function scrollToActiveMark(markEl) {
        if (!markEl) return;
        editor.scrollTop = Math.max(0, markEl.offsetTop - editor.clientHeight / 3);
        syncBackdropScroll();
    }

    function refreshMatches(preserveIndex = true) {
        state.matches = findMatches(editor.value, elements.searchInput.value, getOptions());
        if (!preserveIndex || state.matches.length === 0) {
            state.currentMatchIndex = -1;
        } else if (state.currentMatchIndex >= state.matches.length) {
            state.currentMatchIndex = state.matches.length - 1;
        }
        updateMatchInfo();
        return renderBackdropHighlights();
    }

    function goToMatch(index) {
        if (state.matches.length === 0) return;

        const count = state.matches.length;
        state.currentMatchIndex = ((index % count) + count) % count;
        const match = state.matches[state.currentMatchIndex];

        editor.setSelectionRange(match.start, match.end);
        updateMatchInfo();
        const activeMarkEl = renderBackdropHighlights();
        scrollToActiveMark(activeMarkEl);
        onCursorChange();
    }

    function findNext() {
        if (!elements.searchInput.value) return;
        if (state.matches.length === 0) {
            refreshMatches(false);
            if (state.matches.length === 0) return;
        }

        if (state.currentMatchIndex >= 0) {
            goToMatch(state.currentMatchIndex + 1);
            return;
        }

        const cursorPos = editor.selectionEnd;
        const nextIndex = state.matches.findIndex((m) => m.start >= cursorPos);
        goToMatch(nextIndex >= 0 ? nextIndex : 0);
    }

    function findPrevious() {
        if (!elements.searchInput.value) return;
        if (state.matches.length === 0) {
            refreshMatches(false);
            if (state.matches.length === 0) return;
        }

        if (state.currentMatchIndex >= 0) {
            goToMatch(state.currentMatchIndex - 1);
            return;
        }

        const cursorPos = editor.selectionStart;
        let prevIndex = -1;
        for (let i = state.matches.length - 1; i >= 0; i -= 1) {
            if (state.matches[i].start < cursorPos) {
                prevIndex = i;
                break;
            }
        }
        goToMatch(prevIndex >= 0 ? prevIndex : state.matches.length - 1);
    }

    function replaceCurrent() {
        const term = elements.searchInput.value;
        if (!term) return;
        if (state.matches.length === 0) {
            refreshMatches(false);
            return;
        }

        const singleRegex = buildSearchRegex(term, { ...getOptions(), global: false });
        if (!singleRegex) return;

        const selStart = editor.selectionStart;
        const selEnd = editor.selectionEnd;
        const selected = editor.value.slice(selStart, selEnd);
        const selectedMatches = selected.match(singleRegex);

        let target = null;
        if (selectedMatches && selectedMatches[0].length === selected.length) {
            target = { start: selStart, end: selEnd };
        } else if (state.currentMatchIndex >= 0 && state.matches[state.currentMatchIndex]) {
            target = state.matches[state.currentMatchIndex];
        } else {
            findNext();
            return;
        }

        const replacement = elements.replaceInput.value;
        const scrollTop = editor.scrollTop;
        const newCursor = target.start + replacement.length;

        editor.setRangeText(replacement, target.start, target.end, 'end');
        editor.setSelectionRange(newCursor, newCursor);
        editor.scrollTop = scrollTop;

        onContentChange();
        state.matches = findMatches(editor.value, term, getOptions());

        if (state.matches.length === 0) {
            state.currentMatchIndex = -1;
            updateMatchInfo();
            renderBackdropHighlights();
            return;
        }

        const nextIndex = state.matches.findIndex((m) => m.start >= newCursor);
        goToMatch(nextIndex >= 0 ? nextIndex : 0);
    }

    function replaceAll() {
        const regex = buildSearchRegex(elements.searchInput.value, { ...getOptions(), global: true });
        if (!regex) return;

        const replacement = elements.replaceInput.value;
        const original = editor.value;
        const updated = replaceAllLiteral(original, regex, replacement);
        if (updated === original) return;

        const scrollTop = editor.scrollTop;
        editor.value = updated;
        editor.scrollTop = scrollTop;

        onContentChange();
        refreshMatches(false);
    }

    function clampToViewport() {
        if (elements.dialog.hidden) return;
        const rect = elements.dialog.getBoundingClientRect();
        const margin = 8;
        const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
        const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);

        if (elements.dialog.style.left || elements.dialog.style.top) {
            const currentLeft = parseFloat(elements.dialog.style.left) || rect.left;
            const currentTop = parseFloat(elements.dialog.style.top) || rect.top;
            elements.dialog.style.left = `${Math.min(Math.max(margin, currentLeft), maxLeft)}px`;
            elements.dialog.style.top = `${Math.min(Math.max(margin, currentTop), maxTop)}px`;
        }
    }

    function initDragging() {
        elements.header.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            const rect = elements.dialog.getBoundingClientRect();
            state.drag.active = true;
            state.drag.pointerId = e.pointerId;
            state.drag.offsetX = e.clientX - rect.left;
            state.drag.offsetY = e.clientY - rect.top;

            elements.dialog.style.right = 'auto';
            elements.dialog.style.left = `${rect.left}px`;
            elements.dialog.style.top = `${rect.top}px`;
            elements.header.setPointerCapture(e.pointerId);
        });

        elements.header.addEventListener('pointermove', (e) => {
            if (!state.drag.active || e.pointerId !== state.drag.pointerId) return;
            const rect = elements.dialog.getBoundingClientRect();
            const margin = 8;
            const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
            const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);

            elements.dialog.style.left = `${Math.min(Math.max(margin, e.clientX - state.drag.offsetX), maxLeft)}px`;
            elements.dialog.style.top = `${Math.min(Math.max(margin, e.clientY - state.drag.offsetY), maxTop)}px`;
        });

        const endDrag = (e) => {
            if (!state.drag.active || e.pointerId !== state.drag.pointerId) return;
            state.drag.active = false;
            state.drag.pointerId = null;
        };

        elements.header.addEventListener('pointerup', endDrag);
        elements.header.addEventListener('pointercancel', endDrag);
    }

    function open(focusReplace = false) {
        const selectedText = editor.value.slice(editor.selectionStart, editor.selectionEnd);
        elements.dialog.hidden = false;
        clampToViewport();

        if (selectedText && !selectedText.includes('\n')) {
            elements.searchInput.value = selectedText;
        }

        refreshMatches(false);
        const inputToFocus = focusReplace && elements.searchInput.value ? elements.replaceInput : elements.searchInput;
        inputToFocus.focus();
        inputToFocus.select();
    }

    function close() {
        if (elements.dialog.hidden) return;
        elements.dialog.hidden = true;
        state.matches = [];
        state.currentMatchIndex = -1;
        backdrop.textContent = '';
        editor.focus();
    }

    function bindEvents() {
        elements.closeBtn.addEventListener('click', close);
        elements.searchInput.addEventListener('input', () => {
            refreshMatches(false);
            if (state.matches.length > 0) {
                const firstMark = backdrop.querySelector('mark');
                if (firstMark) scrollToActiveMark(firstMark);
            }
        });
        elements.matchCase.addEventListener('change', () => refreshMatches(false));
        elements.wholeWord.addEventListener('change', () => refreshMatches(false));
        elements.prevMatchBtn.addEventListener('click', findPrevious);
        elements.nextMatchBtn.addEventListener('click', findNext);
        elements.replaceBtn.addEventListener('click', replaceCurrent);
        elements.replaceAllBtn.addEventListener('click', replaceAll);

        elements.searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) findPrevious();
                else findNext();
            }
        });

        elements.replaceInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                replaceCurrent();
            }
        });

        initDragging();
    }

    bindEvents();

    return {
        open,
        close,
        isOpen: () => !elements.dialog.hidden,
        refresh: () => refreshMatches(false),
        renderHighlights: renderBackdropHighlights,
        syncScroll: syncBackdropScroll,
        clampToViewport,
    };
}
