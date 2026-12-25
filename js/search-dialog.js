import { createRangeForOffsets, indexEditorText, offsetOfPoint, replaceRangeText } from './editor-index.js';
import { replaceEditorText } from './editor-text.js';
import { buildSearchRegex, findMatches, replaceAllLiteral } from './text-utils.js';

/**
 * Create and bind Search & Replace supporting both Rich Document and WhatsApp textarea modes.
 * @param {object} params
 * @param {() => HTMLElement} params.getEditor
 * @param {HTMLElement} [params.backdrop]
 * @param {object} params.elements
 * @param {() => void} params.onContentChange
 * @param {() => void} params.onCursorChange
 */
export function createSearchController({ getEditor, backdrop, elements, onContentChange, onCursorChange }) {
    const state = {
        matches: [],
        segments: [],
        currentMatchIndex: -1,
        replacing: false,
        drag: {
            active: false,
            pointerId: null,
            offsetX: 0,
            offsetY: 0,
        },
    };

    function activeEditor() {
        return getEditor();
    }

    function isTextarea(el) {
        return Boolean(el && el.tagName === 'TEXTAREA');
    }

    function getOptions() {
        return {
            matchCase: elements.matchCase.checked,
            wholeWord: elements.wholeWord.checked,
        };
    }

    function syncBackdropScroll() {
        const el = activeEditor();
        if (!backdrop || !isTextarea(el)) return;
        backdrop.scrollTop = el.scrollTop;
        backdrop.scrollLeft = el.scrollLeft;
    }

    function clearHighlights() {
        if (typeof CSS !== 'undefined' && CSS.highlights) {
            CSS.highlights.delete('search-matches');
            CSS.highlights.delete('search-current');
        }
        if (backdrop) backdrop.textContent = '';
    }

    function renderHighlights() {
        const el = activeEditor();
        if (elements.dialog.hidden || !elements.searchInput.value || state.matches.length === 0) {
            clearHighlights();
            return null;
        }

        if (isTextarea(el) && backdrop) {
            const text = el.value;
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

        if (typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined') {
            const allRanges = [];
            const currentRanges = [];
            state.matches.forEach((m, idx) => {
                const r = createRangeForOffsets(state.segments, m.start, m.end);
                if (!r) return;
                if (idx === state.currentMatchIndex) currentRanges.push(r);
                else allRanges.push(r);
            });
            CSS.highlights.set('search-matches', new Highlight(...allRanges));
            CSS.highlights.set('search-current', new Highlight(...currentRanges));
        }
        return null;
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

    function scrollRangeIntoView(el, range) {
        if (!range) return;
        const rect = range.getBoundingClientRect();
        const editorRect = el.getBoundingClientRect();
        if (rect.height > 0 && (rect.top < editorRect.top + 16 || rect.bottom > editorRect.bottom - 16)) {
            el.scrollTop += rect.top - editorRect.top - el.clientHeight / 3;
        }
    }

    /** Moves the search bar below the match it has just found when it would cover it. */
    function uncoverMatch(match) {
        const { dialog } = elements;
        dialog.style.translate = '';
        if (!match) return;
        const found = match.getBoundingClientRect();
        const bar = dialog.getBoundingClientRect();
        if (found.right < bar.left || found.left > bar.right || found.bottom < bar.top || found.top > bar.bottom) return;

        const gap = 8;
        const below = found.bottom + gap;
        const fitsBelow = below + bar.height + gap <= window.innerHeight;
        const top = fitsBelow ? below : Math.max(gap, found.top - gap - bar.height);
        dialog.style.translate = `0 ${Math.round(top - bar.top)}px`;
    }

    function refreshMatches(preserveIndex = true) {
        const el = activeEditor();
        if (isTextarea(el)) {
            state.segments = [];
            state.matches = findMatches(el.value, elements.searchInput.value, getOptions());
        } else {
            const indexed = indexEditorText(el);
            state.segments = indexed.segments;
            state.matches = findMatches(indexed.text, elements.searchInput.value, getOptions());
        }

        if (!preserveIndex || state.matches.length === 0) {
            state.currentMatchIndex = -1;
        } else if (state.currentMatchIndex >= state.matches.length) {
            state.currentMatchIndex = state.matches.length - 1;
        }
        updateMatchInfo();
        return renderHighlights();
    }

    function goToMatch(index) {
        if (state.matches.length === 0) return;

        const el = activeEditor();
        const count = state.matches.length;
        state.currentMatchIndex = ((index % count) + count) % count;
        const match = state.matches[state.currentMatchIndex];

        if (isTextarea(el)) {
            el.setSelectionRange(match.start, match.end);
            updateMatchInfo();
            const activeMarkEl = renderHighlights();
            if (activeMarkEl) {
                el.scrollTop = Math.max(0, activeMarkEl.offsetTop - el.clientHeight / 3);
                syncBackdropScroll();
            }
            uncoverMatch(activeMarkEl);
            onCursorChange();
            return;
        }

        keepDialogFocus(() => {
            const range = selectMatch(match);
            if (range) scrollRangeIntoView(el, range);
            uncoverMatch(range);
            updateMatchInfo();
            renderHighlights();
            onCursorChange();
        });
    }

    /**
     * Selecting text in the rich editor moves the keyboard there, and the next Enter would replace
     * the match with a line break. This gives the keyboard back to the search field or button.
     */
    function keepDialogFocus(action) {
        const focused = document.activeElement;
        action();
        if (elements.dialog.contains(focused) && document.activeElement !== focused) {
            focused.focus({ preventScroll: true });
        }
    }

    function selectMatch(match) {
        const range = createRangeForOffsets(state.segments, match.start, match.end);
        const sel = window.getSelection();
        if (range && sel) {
            sel.removeAllRanges();
            sel.addRange(range);
        }
        return range;
    }

    function getSelectionOffsets(el) {
        if (isTextarea(el)) {
            return { start: el.selectionStart, end: el.selectionEnd };
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
            return { start: 0, end: 0 };
        }
        const range = sel.getRangeAt(0);
        const indexed = indexEditorText(el);
        return {
            start: offsetOfPoint(indexed, range.startContainer, range.startOffset),
            end: offsetOfPoint(indexed, range.endContainer, range.endOffset),
        };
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
        const { end } = getSelectionOffsets(activeEditor());
        const nextIndex = state.matches.findIndex((m) => m.start >= end);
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
        const { start } = getSelectionOffsets(activeEditor());
        let prevIndex = -1;
        for (let i = state.matches.length - 1; i >= 0; i -= 1) {
            if (state.matches[i].start < start) {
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

        const el = activeEditor();
        const replacement = elements.replaceInput.value;

        if (isTextarea(el)) {
            const selStart = el.selectionStart;
            const selEnd = el.selectionEnd;
            const selected = el.value.slice(selStart, selEnd);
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
            const scrollTop = el.scrollTop;
            const newCursor = target.start + replacement.length;
            replaceEditorText(el, el.value.slice(0, target.start) + replacement + el.value.slice(target.end));
            el.setSelectionRange(newCursor, newCursor);
            el.scrollTop = scrollTop;
            onContentChange();
            state.matches = findMatches(el.value, term, getOptions());
            if (state.matches.length === 0) {
                state.currentMatchIndex = -1;
                updateMatchInfo();
                renderHighlights();
                return;
            }
            const nextIndex = state.matches.findIndex((m) => m.start >= newCursor);
            goToMatch(nextIndex >= 0 ? nextIndex : 0);
            return;
        }

        let targetIndex = state.currentMatchIndex;
        const { start: selStart, end: selEnd } = getSelectionOffsets(el);
        const idxBySel = state.matches.findIndex((m) => m.start === selStart && m.end === selEnd);
        if (idxBySel >= 0) targetIndex = idxBySel;
        if (targetIndex < 0 || !state.matches[targetIndex]) {
            findNext();
            return;
        }
        const target = state.matches[targetIndex];
        const range = createRangeForOffsets(state.segments, target.start, target.end);
        if (!range) return;

        const scrollTop = el.scrollTop;
        replaceRangeText(el, range, replacement);
        el.scrollTop = scrollTop;

        onContentChange();
        refreshMatches(false);

        if (state.matches.length > 0) {
            const after = target.start + replacement.length;
            const nextIndex = state.matches.findIndex((m) => m.start >= after);
            goToMatch(nextIndex >= 0 ? nextIndex : 0);
        }
    }

    function replaceAll() {
        const term = elements.searchInput.value;
        const regex = buildSearchRegex(term, { ...getOptions(), global: true });
        if (!regex) return;

        const el = activeEditor();
        const replacement = elements.replaceInput.value;

        if (isTextarea(el)) {
            const original = el.value;
            const updated = replaceAllLiteral(original, regex, replacement);
            if (updated === original) return;
            const scrollTop = el.scrollTop;
            replaceEditorText(el, updated);
            el.scrollTop = scrollTop;
            onContentChange();
            refreshMatches(false);
            return;
        }

        refreshMatches(false);
        if (state.matches.length === 0) return;

        const scrollTop = el.scrollTop;
        // Last to first, so the positions of the remaining matches stay valid
        const matches = [...state.matches];
        state.replacing = true;
        try {
            for (const m of matches.reverse()) {
                const range = createRangeForOffsets(indexEditorText(el).segments, m.start, m.end);
                if (range) replaceRangeText(el, range, replacement);
            }
        } finally {
            state.replacing = false;
        }
        el.scrollTop = scrollTop;

        onContentChange();
        refreshMatches(false);
    }

    function clampToViewport() {
        if (elements.dialog.hidden) return;
        elements.dialog.style.translate = '';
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

            elements.dialog.style.translate = '';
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

        elements.header.addEventListener('pointercancel', endDrag);
        elements.header.addEventListener('pointerup', endDrag);
    }

    function open(focusReplace = false) {
        const el = activeEditor();
        let selectedText = '';
        if (isTextarea(el)) {
            selectedText = el.value.slice(el.selectionStart, el.selectionEnd);
        } else {
            const sel = window.getSelection();
            selectedText = sel && sel.rangeCount > 0 && el.contains(sel.anchorNode) ? sel.toString() : '';
        }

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
        const el = activeEditor();
        const current = state.matches[state.currentMatchIndex];
        elements.dialog.hidden = true;
        el.focus({ preventScroll: true });
        // Leave the cursor on the match that was found last
        if (current && !isTextarea(el)) selectMatch(current);
        state.matches = [];
        state.segments = [];
        state.currentMatchIndex = -1;
        clearHighlights();
    }

    function bindEvents() {
        elements.closeBtn.addEventListener('click', close);
        elements.searchInput.addEventListener('input', () => {
            refreshMatches(false);
            if (state.matches.length > 0) {
                const el = activeEditor();
                if (isTextarea(el) && backdrop) {
                    const firstMark = backdrop.querySelector('mark');
                    if (firstMark) {
                        el.scrollTop = Math.max(0, firstMark.offsetTop - el.clientHeight / 3);
                        syncBackdropScroll();
                    }
                } else {
                    const r = createRangeForOffsets(state.segments, state.matches[0].start, state.matches[0].end);
                    scrollRangeIntoView(el, r);
                }
            }
        });
        elements.matchCase.addEventListener('change', () => refreshMatches(false));
        elements.wholeWord.addEventListener('change', () => refreshMatches(false));
        elements.prevMatchBtn.addEventListener('click', findPrevious);
        elements.nextMatchBtn.addEventListener('click', findNext);
        elements.replaceBtn.addEventListener('click', () => keepDialogFocus(replaceCurrent));
        elements.replaceAllBtn.addEventListener('click', () => keepDialogFocus(replaceAll));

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
                keepDialogFocus(replaceCurrent);
            }
        });

        initDragging();
    }

    bindEvents();

    return {
        open,
        close,
        isReplacing: () => state.replacing,
        isOpen: () => !elements.dialog.hidden,
        refresh: () => refreshMatches(false),
        renderHighlights,
        syncScroll: syncBackdropScroll,
        clampToViewport,
    };
}
