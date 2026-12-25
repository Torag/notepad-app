import { STORAGE_KEYS, resolveInitialTheme, storageGet, storageSet } from './storage.js';
import {
    computeStats,
    convertTextCase,
    getCursorPosition,
    getNotePreview,
    sanitizeFilename,
} from './text-utils.js';
import { createNotesStore } from './notes-store.js';
import { createTodosStore } from './todos-store.js';
import { createTemplatesStore } from './templates-store.js';
import { createTagsStore } from './tags-store.js';
import { highlightFindings, stripHighlightMarkers } from './highlights.js';
import { createPreviewStyler } from './preview-style.js';
import { createSearchController } from './search-dialog.js';
import { createNeonSyncManager } from './neon-sync.js';
import {
    applyWhatsAppFormat,
    getActiveWhatsAppFormats,
    handleListEnter,
    renderWhatsAppPreview,
} from './whatsapp-format.js';
import { replaceEditorText } from './editor-text.js';
import { createRangeForOffsets, indexEditorText, offsetOfPoint, replaceRangeText } from './editor-index.js';
import { createFormatCleaner } from './clear-format.js';
import {
    RICH_DOC_PREFIX,
    contentToEditorHtml,
    editorHtmlToStoredContent,
    isRichContent,
    plainTextToRichHtml,
    richToPlainText,
    richToWhatsApp,
    richToWordDocHtml,
    sanitizePastedHtml,
    whatsAppToRichHtml,
} from './rich-format.js';
import { closeModal, openModal } from './modal.js';
import { createIcon } from './icons.js';
import { createToast } from './toast.js';
import { initTooltips } from './tooltip.js';
import { createPrefsManager, createVoiceDictation, EDITOR_COLOR_PRESETS } from './tools-ui.js';

const dom = {
    workspace: document.getElementById('workspace'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    notesTabBtn: document.getElementById('notesTabBtn'),
    trashTabBtn: document.getElementById('trashTabBtn'),
    trashBadge: document.getElementById('trashBadge'),
    newNoteBtn: document.getElementById('newNoteBtn'),
    trashBanner: document.getElementById('trashBanner'),
    emptyTrashBtn: document.getElementById('emptyTrashBtn'),
    sidebarFilters: document.getElementById('sidebarFilters'),
    noteFilterInput: document.getElementById('noteFilterInput'),
    tagFilterSelect: document.getElementById('tagFilterSelect'),
    manageTagsBtn: document.getElementById('manageTagsBtn'),
    notesList: document.getElementById('notesList'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    noteTagSelect: document.getElementById('noteTagSelect'),
    docToolbar: document.getElementById('docToolbar'),
    formatModeGroup: document.getElementById('formatModeGroup'),
    docControls: document.getElementById('docControls'),
    waControls: document.getElementById('waControls'),
    docBlockSelect: document.getElementById('docBlockSelect'),
    docFontSelect: document.getElementById('docFontSelect'),
    docFontSizeSelect: document.getElementById('docFontSizeSelect'),
    docTextColorInput: document.getElementById('docTextColorInput'),
    docTextColorBar: document.getElementById('docTextColorBar'),
    docHighlightColorInput: document.getElementById('docHighlightColorInput'),
    docHighlightColorBar: document.getElementById('docHighlightColorBar'),
    docLinkBtn: document.getElementById('docLinkBtn'),
    docClearFormatBtn: document.getElementById('docClearFormatBtn'),
    editorStage: document.getElementById('editorStage'),
    editor: document.getElementById('editor'),
    waEditor: document.getElementById('waEditor'),
    waBackdrop: document.getElementById('waBackdrop'),
    caretMirror: document.getElementById('caretMirror'),
    dropOverlay: document.getElementById('dropOverlay'),
    exitZenBtn: document.getElementById('exitZenBtn'),
    editorPreview: document.getElementById('editorPreview'),
    waMessageBody: document.getElementById('waMessageBody'),
    waTimeStamp: document.getElementById('waTimeStamp'),
    copyWhatsAppBtn: document.getElementById('copyWhatsAppBtn'),
    exitPreviewBtn: document.getElementById('exitPreviewBtn'),
    formatPill: document.getElementById('formatPill'),
    pillCaseBtn: document.getElementById('pillCaseBtn'),
    pillCaseMenu: document.getElementById('pillCaseMenu'),
    wordCount: document.getElementById('wordCount'),
    charCount: document.getElementById('charCount'),
    lineCount: document.getElementById('lineCount'),
    cursorPos: document.getElementById('cursorPos'),
    selectionInfo: document.getElementById('selectionInfo'),
    formatHint: document.getElementById('formatHint'),
    widthBtn: document.getElementById('widthBtn'),
    saveChip: document.getElementById('saveChip'),
    saveChipLabel: document.getElementById('saveChipLabel'),
    saveStatus: document.getElementById('saveStatus'),
    syncStatusText: document.getElementById('syncStatusText'),
    syncDot: document.getElementById('syncDot'),
    saveBtn: document.getElementById('saveBtn'),
    clearBtn: document.getElementById('clearBtn'),
    searchBtn: document.getElementById('searchBtn'),
    previewBtn: document.getElementById('previewBtn'),
    tasksBtn: document.getElementById('tasksBtn'),
    tasksBadge: document.getElementById('tasksBadge'),
    tasksDrawer: document.getElementById('tasksDrawer'),
    closeTasksBtn: document.getElementById('closeTasksBtn'),
    enableAlertsBtn: document.getElementById('enableAlertsBtn'),
    todoForm: document.getElementById('todoForm'),
    todoTextInput: document.getElementById('todoTextInput'),
    todoDueInput: document.getElementById('todoDueInput'),
    todosList: document.getElementById('todosList'),
    clearDoneTodosBtn: document.getElementById('clearDoneTodosBtn'),
    reminderToast: document.getElementById('reminderToast'),
    reminderToastText: document.getElementById('reminderToastText'),
    reminderDoneBtn: document.getElementById('reminderDoneBtn'),
    reminderSnoozeBtn: document.getElementById('reminderSnoozeBtn'),
    reminderDismissBtn: document.getElementById('reminderDismissBtn'),
    voiceBtn: document.getElementById('voiceBtn'),
    moreMenuBtn: document.getElementById('moreMenuBtn'),
    moreMenu: document.getElementById('moreMenu'),
    importNoteInput: document.getElementById('importNoteInput'),
    accountBtn: document.getElementById('accountBtn'),
    accountBtnLabel: document.getElementById('accountBtnLabel'),
    installBtn: document.getElementById('installBtn'),
    darkModeBtn: document.getElementById('darkModeBtn'),
    moonIcon: document.getElementById('moonIcon'),
    sunIcon: document.getElementById('sunIcon'),
    cmdIcon: document.getElementById('cmdIcon'),
    themeColorMeta: document.getElementById('themeColorMeta'),
    accountBackdrop: document.getElementById('accountBackdrop'),
    accountDialog: document.getElementById('accountDialog'),
    closeAccountBtn: document.getElementById('closeAccountBtn'),
    authSignedOutView: document.getElementById('authSignedOutView'),
    authResetView: document.getElementById('authResetView'),
    authSignedInView: document.getElementById('authSignedInView'),
    authEditProfileView: document.getElementById('authEditProfileView'),
    googleLoginBtn: document.getElementById('googleLoginBtn'),
    githubLoginBtn: document.getElementById('githubLoginBtn'),
    emailAuthForm: document.getElementById('emailAuthForm'),
    authEmailInput: document.getElementById('authEmailInput'),
    authPasswordInput: document.getElementById('authPasswordInput'),
    emailSignInBtn: document.getElementById('emailSignInBtn'),
    emailSignUpBtn: document.getElementById('emailSignUpBtn'),
    forgotPasswordBtn: document.getElementById('forgotPasswordBtn'),
    resetRequestForm: document.getElementById('resetRequestForm'),
    resetEmailInput: document.getElementById('resetEmailInput'),
    sendResetCodeBtn: document.getElementById('sendResetCodeBtn'),
    resetConfirmForm: document.getElementById('resetConfirmForm'),
    resetOtpInput: document.getElementById('resetOtpInput'),
    resetNewPasswordInput: document.getElementById('resetNewPasswordInput'),
    confirmResetPasswordBtn: document.getElementById('confirmResetPasswordBtn'),
    backToSignInBtn: document.getElementById('backToSignInBtn'),
    userAvatarBadge: document.getElementById('userAvatarBadge'),
    accountUserName: document.getElementById('accountUserName'),
    accountUserEmail: document.getElementById('accountUserEmail'),
    editProfileBtn: document.getElementById('editProfileBtn'),
    profileAvatarPreview: document.getElementById('profileAvatarPreview'),
    presetAvatarsGrid: document.getElementById('presetAvatarsGrid'),
    uploadAvatarBtn: document.getElementById('uploadAvatarBtn'),
    removeAvatarBtn: document.getElementById('removeAvatarBtn'),
    profileImageFileInput: document.getElementById('profileImageFileInput'),
    editProfileForm: document.getElementById('editProfileForm'),
    profileNameInput: document.getElementById('profileNameInput'),
    profileImageInput: document.getElementById('profileImageInput'),
    saveProfileBtn: document.getElementById('saveProfileBtn'),
    backFromProfileBtn: document.getElementById('backFromProfileBtn'),
    changePasswordForm: document.getElementById('changePasswordForm'),
    currentPasswordInput: document.getElementById('currentPasswordInput'),
    newPasswordInput: document.getElementById('newPasswordInput'),
    changePasswordBtn: document.getElementById('changePasswordBtn'),
    autoSyncCheckbox: document.getElementById('autoSyncCheckbox'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    signOutBtn: document.getElementById('signOutBtn'),
    deleteAccountBtn: document.getElementById('deleteAccountBtn'),
    accountStatusBanner: document.getElementById('accountStatusBanner'),
    exportBackupBtn: document.getElementById('exportBackupBtn'),
    importBackupBtn: document.getElementById('importBackupBtn'),
    importBackupInput: document.getElementById('importBackupInput'),
    toolBackdrop: document.getElementById('toolBackdrop'),
    commandDialog: document.getElementById('commandDialog'),
    commandInput: document.getElementById('commandInput'),
    commandList: document.getElementById('commandList'),
    settingsDialog: document.getElementById('settingsDialog'),
    prefTheme: document.getElementById('prefTheme'),
    prefFontSize: document.getElementById('prefFontSize'),
    prefBgColor: document.getElementById('prefBgColor'),
    prefTextColor: document.getElementById('prefTextColor'),
    resetColorsBtn: document.getElementById('resetColorsBtn'),
    colorPresetGrid: document.getElementById('colorPresetGrid'),
    prefMono: document.getElementById('prefMono'),
    prefZen: document.getElementById('prefZen'),
    prefNarrow: document.getElementById('prefNarrow'),
    templatesDialog: document.getElementById('templatesDialog'),
    saveTemplateForm: document.getElementById('saveTemplateForm'),
    newTemplateNameInput: document.getElementById('newTemplateNameInput'),
    templatesList: document.getElementById('templatesList'),
    tagsDialog: document.getElementById('tagsDialog'),
    createTagForm: document.getElementById('createTagForm'),
    newTagNameInput: document.getElementById('newTagNameInput'),
    newTagColorInput: document.getElementById('newTagColorInput'),
    tagsManageList: document.getElementById('tagsManageList'),
    shareBtn: document.getElementById('shareBtn'),
    shareDialog: document.getElementById('shareDialog'),
    shareLinkBox: document.getElementById('shareLinkBox'),
    shareUrlInput: document.getElementById('shareUrlInput'),
    copyShareUrlBtn: document.getElementById('copyShareUrlBtn'),
    shareStatusBanner: document.getElementById('shareStatusBanner'),
    generateShareBtn: document.getElementById('generateShareBtn'),
    revokeShareBtn: document.getElementById('revokeShareBtn'),
    aiDialog: document.getElementById('aiDialog'),
    aiStatusText: document.getElementById('aiStatusText'),
    aiResultOutput: document.getElementById('aiResultOutput'),
    aiApplyBtn: document.getElementById('aiApplyBtn'),
    aiInsertBtn: document.getElementById('aiInsertBtn'),
    aiAddTasksBtn: document.getElementById('aiAddTasksBtn'),
};

const store = createNotesStore();
const todosStore = createTodosStore();
const templatesStore = createTemplatesStore();
const tagsStore = createTagsStore();
const prefs = createPrefsManager();
const toast = createToast({
    root: document.getElementById('toast'),
    text: document.getElementById('toastText'),
    actionBtn: document.getElementById('toastActionBtn'),
    closeBtn: document.getElementById('toastCloseBtn'),
});
const previewStyler = createPreviewStyler({
    preview: dom.editorPreview,
    toggleBtn: document.getElementById('customizePreviewBtn'),
    panel: document.getElementById('previewStylePanel'),
    highlightsBtn: document.getElementById('highlightsBtn'),
    highlightsPanel: document.getElementById('highlightsPanel'),
    onHighlightsChange: () => refreshPreview(),
});

let saveTimer = null;
let autoSyncTimer = null;
let deferredInstallPrompt = null;
let isPreviewMode = false;
let sidebarTab = 'notes';
let todoFilter = 'all';
let activeReminderId = null;
let waitingReminderIds = [];
const formatCleaner = createFormatCleaner(dom.editor);
let editingTodoId = null;
let activeToolDialog = null;
let lastAiTasks = [];
let commandItems = [];
let commandIndex = 0;
let storageFailed = false;
let findingIndex = -1;
let emptyTrashArmed = false;
let emptyTrashTimer = null;
let purgeArmedId = null;
let purgeTimer = null;
let savedEditorRange = null;
let changingCase = false;
let formatMode = storageGet(STORAGE_KEYS.FORMAT_MODE) === 'whatsapp' ? 'whatsapp' : 'doc';

function getActiveEditorElement() {
    return formatMode === 'whatsapp' ? dom.waEditor : dom.editor;
}

function isCompactViewport() {
    return window.innerWidth <= 820;
}

function applyTheme(theme) {
    const normalized = theme === 'dark' || theme === 'cmd' ? theme : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    previewStyler.render();
    dom.darkModeBtn.setAttribute('aria-pressed', String(normalized !== 'light'));
    dom.moonIcon.hidden = normalized !== 'light';
    dom.sunIcon.hidden = normalized !== 'dark';
    if (dom.cmdIcon) dom.cmdIcon.hidden = normalized !== 'cmd';
    const labels = {
        light: 'Theme: Light (click for Dark)',
        dark: 'Theme: Dark (click for Command Line)',
        cmd: 'Theme: Command Line (click for Light)',
    };
    dom.darkModeBtn.title = labels[normalized];
    if (dom.prefTheme) dom.prefTheme.value = normalized;
    if (dom.themeColorMeta) {
        const metaColors = { light: '#eef0f4', dark: '#0b0d11', cmd: '#050a06' };
        dom.themeColorMeta.setAttribute('content', metaColors[normalized]);
    }
}

function setTheme(theme) {
    const normalized = theme === 'dark' || theme === 'cmd' ? theme : 'light';
    applyTheme(normalized);
    storageSet(STORAGE_KEYS.THEME, normalized);
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const order = ['light', 'dark', 'cmd'];
    const idx = order.indexOf(current);
    const next = order[(idx + 1) % order.length];
    setTheme(next);
}

function setSidebarOpen(open, persist = true) {
    dom.workspace.classList.toggle('sidebar-collapsed', !open);
    // At once, while the closing animation is still running
    document.getElementById('notesSidebar').inert = !open;
    dom.sidebarToggleBtn.setAttribute('aria-expanded', String(open));
    dom.sidebarBackdrop.hidden = !(open && isCompactViewport());
    if (persist) {
        storageSet(STORAGE_KEYS.SIDEBAR, open ? 'open' : 'closed');
    }
}

function getEditorTextBeforeCursor() {
    if (formatMode === 'whatsapp') {
        return dom.waEditor.value.slice(0, dom.waEditor.selectionStart);
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !dom.editor.contains(sel.anchorNode)) {
        return getEditorPlainText();
    }
    const range = sel.getRangeAt(0);
    const indexed = indexEditorText(dom.editor);
    return indexed.text.slice(0, offsetOfPoint(indexed, range.startContainer, range.startOffset));
}

function getEditorPlainText() {
    if (formatMode === 'whatsapp') {
        return dom.waEditor.value;
    }
    return richToPlainText(getEditorStoredContent());
}

function getEditorStoredContent() {
    if (formatMode === 'whatsapp') {
        return dom.waEditor.value;
    }
    return editorHtmlToStoredContent(dom.editor.innerHTML);
}

function updateEmptyEditorState() {
    const hasMedia = Boolean(dom.editor.querySelector('hr'));
    const plain = (dom.editor.innerText || '').replace(/\n$/, '');
    dom.editor.classList.toggle('is-empty', !hasMedia && plain.length === 0);
}

function applyFormatModeUI() {
    const isWa = formatMode === 'whatsapp';
    for (const btn of dom.formatModeGroup.querySelectorAll('[data-format-mode]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.formatMode === formatMode));
    }
    dom.docControls.hidden = isWa;
    dom.waControls.hidden = !isWa;
    dom.editor.hidden = isWa;
    dom.waEditor.hidden = !isWa;
    dom.waBackdrop.hidden = !isWa;
    if (dom.formatPill) {
        for (const item of dom.formatPill.querySelectorAll('[data-only-mode]')) {
            item.hidden = item.dataset.onlyMode !== formatMode;
        }
    }
    dom.formatHint.replaceChildren(
        ...(isWa
            ? ['*bold*', '_italic_', '~strike~', '`code`', '==mark==']
            : ['Select text to format', 'Ctrl+K for commands']
        ).map((hint) => {
            const el = document.createElement(isWa ? 'code' : 'span');
            el.textContent = hint;
            return el;
        })
    );
}

function setFormatMode(nextMode, { convert = true, save = true, focus = false } = {}) {
    const normalized = nextMode === 'whatsapp' ? 'whatsapp' : 'doc';
    if (normalized !== formatMode) {
        if (convert) {
            if (normalized === 'whatsapp') {
                const stored = editorHtmlToStoredContent(dom.editor.innerHTML);
                dom.waEditor.value = richToWhatsApp(stored);
            } else {
                dom.editor.innerHTML = whatsAppToRichHtml(dom.waEditor.value);
                savedEditorRange = null;
                updateEmptyEditorState();
            }
        }
        formatMode = normalized;
        storageSet(STORAGE_KEYS.FORMAT_MODE, formatMode);
    }
    applyFormatModeUI();
    hideFormatPill();
    updateStats();
    updateToolbarState();
    if (search.isOpen()) search.refresh();
    if (isPreviewMode) refreshPreview();
    if (save) persistActiveContent();
    if (focus) getActiveEditorElement().focus();
}

function setEditorStoredContent(content) {
    if (isRichContent(content) && formatMode !== 'doc') {
        setFormatMode('doc', { convert: false, save: false });
    }
    if (formatMode === 'whatsapp') {
        dom.waEditor.value = content || '';
    } else {
        dom.editor.innerHTML = contentToEditorHtml(content);
        savedEditorRange = null;
        updateEmptyEditorState();
    }
}

function saveEditorSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && dom.editor.contains(sel.anchorNode)) {
        savedEditorRange = sel.getRangeAt(0).cloneRange();
    }
}

function restoreEditorSelection() {
    dom.editor.focus({ preventScroll: true });
    if (!savedEditorRange) return false;
    const sel = window.getSelection();
    if (!sel) return false;
    try {
        sel.removeAllRanges();
        sel.addRange(savedEditorRange);
        return true;
    } catch {
        return false;
    }
}

function updateCursorPosition() {
    const before = getEditorTextBeforeCursor();
    const { line, column } = getCursorPosition(before, before.length);
    dom.cursorPos.textContent = `Ln ${line}, Col ${column}`;
    updateSelectionInfo();
}

function updateSelectionInfo() {
    let selected = '';
    if (formatMode === 'whatsapp') {
        selected = dom.waEditor.value.slice(dom.waEditor.selectionStart, dom.waEditor.selectionEnd);
    } else {
        const sel = window.getSelection();
        if (sel && dom.editor.contains(sel.anchorNode)) selected = sel.toString();
    }
    dom.selectionInfo.hidden = !selected;
    if (selected) {
        const { words, characters } = computeStats(selected);
        dom.selectionInfo.textContent = `${words} ${words === 1 ? 'word' : 'words'}, ${characters} selected`;
    }
}

function updateStats() {
    updateEmptyEditorState();
    const plain = getEditorPlainText();
    const { words, characters, lines } = computeStats(plain);
    dom.wordCount.textContent = `Words: ${words}`;
    dom.charCount.textContent = `Characters: ${characters}`;
    dom.lineCount.textContent = `Lines: ${lines}`;
    updateCursorPosition();
}

/** Message for an empty list, with an optional button that leads out of it. */
function createEmptyState({ icon, title, text = '', actionLabel = '', onAction = null }) {
    const li = document.createElement('li');
    li.className = 'notes-empty';
    const badge = document.createElement('span');
    badge.className = 'empty-icon';
    badge.appendChild(createIcon(icon));
    const heading = document.createElement('strong');
    heading.textContent = title;
    li.append(badge, heading);
    if (text) {
        const p = document.createElement('p');
        p.textContent = text;
        li.appendChild(p);
    }
    if (onAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary btn-sm';
        btn.textContent = actionLabel;
        btn.addEventListener('click', (e) => {
            // The list is redrawn, so the click must not go on to the list's own handler
            e.stopPropagation();
            onAction();
        });
        li.appendChild(btn);
    }
    return li;
}

function createGroupLabel(text) {
    const li = document.createElement('li');
    li.className = 'notes-group';
    li.textContent = text;
    return li;
}

function createNoteTime(timestamp) {
    const time = document.createElement('time');
    time.className = 'note-item-time';
    const date = new Date(timestamp);
    const now = new Date();
    time.dateTime = date.toISOString();
    if (date.toDateString() === now.toDateString()) {
        time.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else {
        const sameYear = date.getFullYear() === now.getFullYear();
        time.textContent = date.toLocaleDateString([], {
            day: 'numeric',
            month: 'short',
            ...(sameYear ? {} : { year: 'numeric' }),
        });
    }
    return time;
}

function clearFilters() {
    dom.noteFilterInput.value = '';
    dom.tagFilterSelect.value = '';
    renderNotesList();
    dom.noteFilterInput.focus();
}

function resetEmptyTrashArm() {
    emptyTrashArmed = false;
    if (emptyTrashTimer) {
        clearTimeout(emptyTrashTimer);
        emptyTrashTimer = null;
    }
    if (dom.emptyTrashBtn) {
        dom.emptyTrashBtn.textContent = 'Empty';
    }
}

/** The first click on "Delete forever" asks, the second one deletes. */
function armPurge(noteId) {
    clearTimeout(purgeTimer);
    purgeArmedId = noteId;
    if (noteId) purgeTimer = setTimeout(() => armPurge(null), 3500);
    if (sidebarTab !== 'trash') return;
    renderNotesList();
    if (noteId) dom.notesList.querySelector('.note-action-btn.armed')?.focus();
}

function updateTrashBadge() {
    const count = store.getTrashCount();
    dom.trashBadge.textContent = String(count);
    dom.trashBadge.hidden = count === 0;
    const showEmpty = sidebarTab === 'trash' && count > 0;
    dom.emptyTrashBtn.hidden = !showEmpty;
    if (!showEmpty) resetEmptyTrashArm();
}

function setSidebarTab(tab) {
    sidebarTab = tab === 'trash' ? 'trash' : 'notes';
    const isTrash = sidebarTab === 'trash';
    if (!isTrash) resetEmptyTrashArm();
    dom.notesTabBtn.classList.toggle('active', !isTrash);
    dom.trashTabBtn.classList.toggle('active', isTrash);
    dom.notesTabBtn.setAttribute('aria-selected', String(!isTrash));
    dom.trashTabBtn.setAttribute('aria-selected', String(isTrash));
    dom.newNoteBtn.hidden = isTrash;
    dom.sidebarFilters.hidden = isTrash;
    dom.trashBanner.hidden = !isTrash;
    updateTrashBadge();
    renderNotesList();
}

function renderNotesList() {
    updateTrashBadge();
    const fragment = document.createDocumentFragment();

    if (sidebarTab === 'trash') {
        const trashed = store.getTrashedNotes();
        if (trashed.length === 0) {
            fragment.appendChild(
                createEmptyState({ icon: 'trash', title: 'Trash is empty', text: 'Deleted notes wait here until you restore them.' })
            );
            dom.notesList.replaceChildren(fragment);
            return;
        }

        for (const note of trashed) {
            const li = document.createElement('li');
            li.className = 'note-item trash-item';

            const info = document.createElement('div');
            info.className = 'note-select-btn';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'note-item-title';
            titleSpan.textContent = note.title;

            const previewSpan = document.createElement('span');
            previewSpan.className = 'note-item-preview';
            previewSpan.textContent = getNotePreview(note.content);

            info.appendChild(titleSpan);
            info.appendChild(previewSpan);

            const actions = document.createElement('div');
            actions.className = 'note-item-actions';

            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'note-action-btn';
            restoreBtn.dataset.action = 'restore';
            restoreBtn.dataset.noteId = note.id;
            restoreBtn.title = 'Restore note';
            restoreBtn.setAttribute('aria-label', `Restore ${note.title}`);
            restoreBtn.appendChild(createIcon('undo'));

            const purgeBtn = document.createElement('button');
            purgeBtn.type = 'button';
            purgeBtn.className = 'note-action-btn delete';
            purgeBtn.dataset.action = 'purge';
            purgeBtn.dataset.noteId = note.id;
            purgeBtn.classList.toggle('armed', purgeArmedId === note.id);
            purgeBtn.title = 'Delete forever';
            purgeBtn.setAttribute('aria-label', `Permanently delete ${note.title}`);
            if (purgeArmedId === note.id) purgeBtn.textContent = 'Delete?';
            else purgeBtn.appendChild(createIcon('trash'));

            actions.appendChild(restoreBtn);
            actions.appendChild(purgeBtn);
            li.appendChild(info);
            li.appendChild(actions);
            fragment.appendChild(li);
        }

        dom.notesList.replaceChildren(fragment);
        return;
    }

    const active = store.getActiveNote();
    const filtered = store.filterNotes(dom.noteFilterInput.value, dom.tagFilterSelect.value);

    if (filtered.length === 0) {
        fragment.appendChild(
            createEmptyState({
                icon: 'search',
                title: 'No matching notes',
                text: 'Try another word or tag.',
                actionLabel: 'Clear search',
                onAction: clearFilters,
            })
        );
        dom.notesList.replaceChildren(fragment);
        return;
    }

    const hasPinned = filtered.some((note) => note.pinned);
    let group = '';
    for (const note of filtered) {
        const nextGroup = note.pinned ? 'Pinned' : 'Recent';
        if (hasPinned && nextGroup !== group) fragment.appendChild(createGroupLabel(nextGroup));
        group = nextGroup;

        const li = document.createElement('li');
        const isActive = active && note.id === active.id;
        li.className = isActive ? 'note-item active' : 'note-item';

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'note-select-btn';
        selectBtn.dataset.noteId = note.id;
        if (isActive) {
            selectBtn.setAttribute('aria-current', 'true');
        }

        const metaRow = document.createElement('span');
        metaRow.className = 'note-meta-row';

        if (note.pinned) {
            const pinBadge = document.createElement('span');
            pinBadge.className = 'note-pin-badge';
            pinBadge.appendChild(createIcon('pin'));
            pinBadge.title = 'Pinned';
            metaRow.appendChild(pinBadge);
        }

        const titleSpan = document.createElement('span');
        titleSpan.className = 'note-item-title';
        titleSpan.textContent = note.title;
        metaRow.appendChild(titleSpan);

        if (note.tag) {
            const tagPill = document.createElement('span');
            tagPill.className = 'note-tag-pill';
            tagPill.dataset.tag = note.tag;
            tagPill.title = tagsStore.getTagLabel(note.tag);
            tagPill.textContent = tagsStore.getTagLabel(note.tag);
            const tagColor = tagsStore.getTagColor(note.tag);
            if (tagColor) tagPill.style.setProperty('--tag-color', tagColor);
            metaRow.appendChild(tagPill);
        }

        const previewSpan = document.createElement('span');
        previewSpan.className = 'note-item-preview';
        previewSpan.textContent = getNotePreview(note.content);

        const detailRow = document.createElement('span');
        detailRow.className = 'note-detail-row';
        detailRow.append(createNoteTime(note.updatedAt), previewSpan);

        selectBtn.appendChild(metaRow);
        selectBtn.appendChild(detailRow);

        const actions = document.createElement('div');
        actions.className = 'note-item-actions';

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = note.pinned ? 'note-action-btn pinned' : 'note-action-btn';
        pinBtn.dataset.action = 'pin';
        pinBtn.dataset.noteId = note.id;
        pinBtn.title = note.pinned ? 'Unpin note' : 'Pin note';
        pinBtn.setAttribute('aria-label', `${note.pinned ? 'Unpin' : 'Pin'} ${note.title}`);
        pinBtn.appendChild(createIcon('pin'));

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'note-action-btn rename';
        renameBtn.dataset.action = 'rename';
        renameBtn.dataset.noteId = note.id;
        renameBtn.setAttribute('aria-label', `Rename ${note.title}`);
        renameBtn.title = 'Rename note';
        renameBtn.appendChild(createIcon('pencil'));

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'note-action-btn delete';
        deleteBtn.dataset.action = 'delete';
        deleteBtn.dataset.noteId = note.id;
        deleteBtn.setAttribute('aria-label', `Move ${note.title} to Trash`);
        deleteBtn.title = 'Move to Trash';
        deleteBtn.appendChild(createIcon('trash'));

        actions.appendChild(pinBtn);
        actions.appendChild(renameBtn);
        actions.appendChild(deleteBtn);

        li.appendChild(selectBtn);
        li.appendChild(actions);
        fragment.appendChild(li);
    }

    if (store.isUntouched()) {
        fragment.appendChild(
            createEmptyState({
                icon: 'note',
                title: 'No notes yet',
                text: 'Start writing, or open a .txt or .md file.',
                actionLabel: 'Import a file',
                onAction: () => dom.importNoteInput.click(),
            })
        );
    }

    dom.notesList.replaceChildren(fragment);
}

function renderTagSelectors() {
    const tags = tagsStore.getTags();
    const prevFilter = dom.tagFilterSelect.value;

    const noteFrag = document.createDocumentFragment();
    const noTagOpt = document.createElement('option');
    noTagOpt.value = '';
    noTagOpt.textContent = 'No tag';
    noteFrag.appendChild(noTagOpt);

    const filterFrag = document.createDocumentFragment();
    const allTagsOpt = document.createElement('option');
    allTagsOpt.value = '';
    allTagsOpt.textContent = 'All tags';
    filterFrag.appendChild(allTagsOpt);

    for (const t of tags) {
        const opt1 = document.createElement('option');
        opt1.value = t.id;
        opt1.textContent = t.name;
        noteFrag.appendChild(opt1);

        const opt2 = document.createElement('option');
        opt2.value = t.id;
        opt2.textContent = t.name;
        filterFrag.appendChild(opt2);
    }

    const manageOpt = document.createElement('option');
    manageOpt.value = '__manage__';
    manageOpt.textContent = '+ Manage tags...';
    noteFrag.appendChild(manageOpt);

    dom.noteTagSelect.replaceChildren(noteFrag);
    dom.tagFilterSelect.replaceChildren(filterFrag);

    const active = store.getActiveNote();
    dom.noteTagSelect.value = active && active.tag && tags.some((t) => t.id === active.tag) ? active.tag : '';
    dom.tagFilterSelect.value = prevFilter && tags.some((t) => t.id === prevFilter) ? prevFilter : '';
}

function loadActiveNoteIntoEditor() {
    const active = store.getActiveNote();
    if (!active) return;
    dom.noteTitleInput.value = active.title;
    dom.noteTagSelect.value = active.tag && tagsStore.getTags().some((t) => t.id === active.tag) ? active.tag : '';
    setEditorStoredContent(active.content);
    getActiveEditorElement().scrollTop = 0;
    hideFormatPill();
    updateStats();
    updateToolbarState();
    renderNotesList();
    if (isPreviewMode) {
        refreshPreview();
    }
    if (search.isOpen()) {
        search.refresh();
    }
}

/** Redraw after a sync or a change in another tab, without disturbing someone who is typing. */
function refreshAfterExternalChange(message) {
    const active = store.getActiveNote();
    for (const n of store.getNotes()) {
        if (n.tag) tagsStore.ensureTagExists(n.tag);
    }
    renderTagSelectors();
    renderNotesList();
    if (document.activeElement !== dom.noteTitleInput || dom.noteTitleInput.value.trim() !== active.title) {
        dom.noteTitleInput.value = active.title;
    }
    if (getEditorStoredContent() !== active.content) {
        const el = getActiveEditorElement();
        const scrollTop = el.scrollTop;
        setEditorStoredContent(active.content);
        getActiveEditorElement().scrollTop = scrollTop;
        hideFormatPill();
        updateStats();
        updateToolbarState();
        if (isPreviewMode) refreshPreview();
        if (search.isOpen()) search.refresh();
    }
    if (message) dom.saveStatus.textContent = message;
}

function setPillCaseMenuOpen(open) {
    if (!dom.pillCaseBtn || !dom.pillCaseMenu) return;
    dom.pillCaseBtn.setAttribute('aria-expanded', String(open));
    dom.pillCaseMenu.hidden = !open;
}

function hideFormatPill() {
    setPillCaseMenuOpen(false);
    if (dom.formatPill) {
        dom.formatPill.hidden = true;
    }
}

function updateFormatPillPosition() {
    if (!dom.formatPill || isPreviewMode) {
        hideFormatPill();
        return;
    }

    let markerRect = null;
    if (formatMode === 'whatsapp') {
        if (!dom.caretMirror) {
            hideFormatPill();
            return;
        }
        const start = dom.waEditor.selectionStart;
        const end = dom.waEditor.selectionEnd;
        if (start === end || document.activeElement !== dom.waEditor) {
            hideFormatPill();
            return;
        }
        const text = dom.waEditor.value;
        const marker = document.createElement('span');
        marker.textContent = text.slice(start, end) || '\u200b';
        dom.caretMirror.replaceChildren(
            document.createTextNode(text.slice(0, start)),
            marker,
            document.createTextNode(text.slice(end))
        );
        dom.caretMirror.scrollTop = dom.waEditor.scrollTop;
        markerRect = marker.getBoundingClientRect();
    } else {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !dom.editor.contains(sel.anchorNode)) {
            hideFormatPill();
            return;
        }
        markerRect = sel.getRangeAt(0).getBoundingClientRect();
    }

    if (!markerRect || (markerRect.width === 0 && markerRect.height === 0)) {
        hideFormatPill();
        return;
    }

    const stageRect = dom.editorStage.getBoundingClientRect();
    dom.formatPill.hidden = false;
    const pillRect = dom.formatPill.getBoundingClientRect();

    const anchorCenterX = markerRect.left - stageRect.left + markerRect.width / 2;
    const margin = 8;
    const maxLeft = Math.max(margin, stageRect.width - pillRect.width - margin);
    const left = Math.min(Math.max(margin, anchorCenterX - pillRect.width / 2), maxLeft);

    const spaceAbove = markerRect.top - stageRect.top;
    let top = spaceAbove - pillRect.height - 8;
    if (top < margin) {
        top = Math.min(
            Math.max(margin, markerRect.bottom - stageRect.top + 8),
            Math.max(margin, stageRect.height - pillRect.height - margin)
        );
    }

    dom.formatPill.style.left = `${Math.round(left)}px`;
    dom.formatPill.style.top = `${Math.round(top)}px`;
}

function execDocCommand(command, value = null) {
    if ((command === 'undo' || command === 'redo') && formatCleaner[command]()) {
        afterCleanerChange();
        return;
    }
    restoreEditorSelection();
    try {
        document.execCommand('styleWithCSS', false, true);
    } catch {
        // Ignore in browsers that reject styleWithCSS
    }
    // Chrome moves the cursor to the start of the line when it makes a list
    const sel = window.getSelection();
    const caret = /^insert(?:Uno|O)rderedList$/.test(command) && sel?.isCollapsed && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    const caretOffset =
        caret && dom.editor.contains(caret.startContainer) && caret.startContainer.nodeType === Node.TEXT_NODE
            ? offsetOfPoint(indexEditorText(dom.editor), caret.startContainer, caret.startOffset)
            : -1;
    document.execCommand(command, false, value);
    if (caretOffset >= 0) {
        const seg = indexEditorText(dom.editor).segments.find(
            (s) => s.node.nodeType === Node.TEXT_NODE && caretOffset >= s.start && caretOffset <= s.end
        );
        if (seg) sel.collapse(seg.node, caretOffset - seg.start);
    }
    saveEditorSelection();
    updateStats();
    updateToolbarState();
    scheduleSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
}

/** Back to normal text; lists and links stay. Without a selection it clears the current line. */
function clearFormatting() {
    restoreEditorSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !dom.editor.contains(sel.anchorNode)) return;
    if (formatCleaner.clear(sel.getRangeAt(0))) afterCleanerChange();
}

function afterCleanerChange() {
    saveEditorSelection();
    updateStats();
    updateToolbarState();
    scheduleSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
}

function applyInlineFontSize(sizePx) {
    if (!sizePx) return;
    restoreEditorSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !dom.editor.contains(sel.anchorNode)) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
        const span = document.createElement('span');
        span.style.fontSize = sizePx;
        span.appendChild(document.createTextNode('\u200b'));
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStart(span.firstChild, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
    } else {
        const selected = range.toString();
        // Without CSS the browser marks the text with <font size="7">, which is swapped below
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');
        for (const fontEl of dom.editor.querySelectorAll('font[size="7"]')) {
            const span = document.createElement('span');
            span.style.fontSize = sizePx;
            while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
            fontEl.replaceWith(span);
        }
        // Fallback if font tag wasn't wrapped
        if (selected && !dom.editor.innerHTML.includes(`font-size: ${sizePx}`)) {
            const span = document.createElement('span');
            span.style.fontSize = sizePx;
            span.appendChild(range.extractContents());
            range.insertNode(span);
        }
    }
    saveEditorSelection();
    updateStats();
    updateToolbarState();
    scheduleSave();
}

function insertLinkPrompt() {
    restoreEditorSelection();
    const sel = window.getSelection();
    const currentText = sel ? sel.toString().trim() : '';
    const url = window.prompt('Enter link URL (https://... or mailto:...):', 'https://');
    if (!url) return;
    const cleanUrl = url.trim();
    if (!/^(?:https?:\/\/|mailto:)/i.test(cleanUrl)) {
        dom.saveStatus.textContent = 'URL must start with https://, http://, or mailto:';
        return;
    }
    if (currentText) {
        execDocCommand('createLink', cleanUrl);
    } else {
        const a = document.createElement('a');
        a.href = cleanUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = cleanUrl;
        const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
        if (range && dom.editor.contains(range.commonAncestorContainer)) {
            range.insertNode(a);
            range.setStartAfter(a);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
            updateStats();
            scheduleSave();
        }
    }
}

function updateToolbarState() {
    if (!dom.docToolbar) return;
    if (formatMode === 'whatsapp') {
        const { value, selectionStart, selectionEnd } = dom.waEditor;
        const active = getActiveWhatsAppFormats(value, selectionStart, selectionEnd);
        for (const btn of dom.waControls.querySelectorAll('[data-wa-cmd]')) {
            btn.setAttribute('aria-pressed', String(active.has(btn.dataset.waCmd)));
        }
        return;
    }
    const inEditor = document.activeElement === dom.editor || Boolean(savedEditorRange);
    for (const btn of dom.docToolbar.querySelectorAll('[data-doc-cmd]')) {
        const cmd = btn.dataset.docCmd;
        if (cmd === 'undo' || cmd === 'redo' || cmd === 'indent' || cmd === 'outdent' || cmd === 'insertHorizontalRule') {
            continue;
        }
        try {
            btn.setAttribute('aria-pressed', String(inEditor && document.queryCommandState(cmd)));
        } catch {
            btn.setAttribute('aria-pressed', 'false');
        }
    }

    const sel = window.getSelection();
    const anchor = sel && sel.rangeCount > 0 && dom.editor.contains(sel.anchorNode)
        ? (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode)
        : null;
    if (anchor && dom.docBlockSelect) {
        const block = anchor.closest('h1, h2, h3, blockquote, pre, p, div');
        const isIndent = block?.tagName === 'BLOCKQUOTE' && block.style.marginLeft === '40px';
        const tag = block && block !== dom.editor && !isIndent ? block.tagName.toLowerCase() : 'p';
        dom.docBlockSelect.value = ['h1', 'h2', 'h3', 'blockquote', 'pre'].includes(tag) ? tag : 'p';

        // Without this, picking the value already shown would do nothing for the next selection
        const plainFont = (name) => name.replace(/["']/g, '').replace(/\s*,\s*/g, ',').toLowerCase();
        const font = plainFont(document.queryCommandValue('fontName') || '');
        dom.docFontSelect.value = [...dom.docFontSelect.options].find((o) => o.value && plainFont(o.value) === font)?.value || '';
        const sized = anchor.closest('[style*="font-size"]');
        const size = sized && dom.editor.contains(sized) ? sized.style.fontSize : '';
        dom.docFontSizeSelect.value = [...dom.docFontSizeSelect.options].some((o) => o.value === size) ? size : '';
    }
}

function applyWhatsAppSyntax(format) {
    const start = dom.waEditor.selectionStart;
    const end = dom.waEditor.selectionEnd;
    const scrollTop = dom.waEditor.scrollTop;
    const result = applyWhatsAppFormat(dom.waEditor.value, start, end, format);

    replaceEditorText(dom.waEditor, result.text);
    dom.waEditor.focus();
    dom.waEditor.setSelectionRange(result.selectionStart, result.selectionEnd);
    dom.waEditor.scrollTop = scrollTop;

    updateStats();
    updateToolbarState();
    scheduleSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
    updateFormatPillPosition();
}

function applyFormat(format) {
    if (formatMode === 'whatsapp') {
        applyWhatsAppSyntax(format);
        return;
    }
    if (format === 'bold') execDocCommand('bold');
    else if (format === 'italic') execDocCommand('italic');
    else if (format === 'underline') execDocCommand('underline');
    else if (format === 'strike') execDocCommand('strikeThrough');
    else if (format === 'highlight') execDocCommand('hiliteColor', dom.docHighlightColorInput?.value || '#fef08a');
    else if (format === 'numbered') execDocCommand('insertOrderedList');
    else if (format === 'bullet') execDocCommand('insertUnorderedList');
    else if (format === 'link') insertLinkPrompt();
    else if (format === 'clear') clearFormatting();
    updateFormatPillPosition();
}

function getFindings() {
    const markerOn = previewStyler.getHighlights().marker;
    return [...dom.waMessageBody.querySelectorAll('.wa-highlight')].filter(
        (el) => markerOn || el.dataset.kind !== 'marker'
    );
}

function updateFindingsBar() {
    const count = getFindings().length;
    document.getElementById('findingsNav').hidden = count === 0;
    document.getElementById('findingsCount').textContent =
        findingIndex >= 0 ? `${findingIndex + 1} of ${count}` : `${count} found`;
}

function goToFinding(step) {
    const findings = getFindings();
    if (findings.length === 0) return;
    if (findingIndex < 0) findingIndex = step > 0 ? 0 : findings.length - 1;
    else findingIndex = (findingIndex + step + findings.length) % findings.length;
    findings.forEach((el, i) => el.classList.toggle('current', i === findingIndex));
    findings[findingIndex].scrollIntoView({ block: 'center' });
    updateFindingsBar();
}

function refreshPreview() {
    renderWhatsAppPreview(dom.waMessageBody, richToWhatsApp(getEditorStoredContent()));
    highlightFindings(dom.waMessageBody, previewStyler.getHighlights());
    findingIndex = -1;
    updateFindingsBar();
    if (dom.waTimeStamp) {
        const active = store.getActiveNote();
        const ts = active && active.updatedAt ? active.updatedAt : Date.now();
        dom.waTimeStamp.textContent = formatSyncTime(ts) || 'Now';
    }
}

function setPreviewMode(enabled) {
    isPreviewMode = Boolean(enabled);
    dom.previewBtn.setAttribute('aria-pressed', String(isPreviewMode));
    dom.editorPreview.hidden = !isPreviewMode;
    if (dom.docToolbar) dom.docToolbar.hidden = isPreviewMode;
    if (isPreviewMode) {
        hideFormatPill();
        refreshPreview();
    } else {
        getActiveEditorElement().focus();
    }
}

function formatSyncTime(timestamp) {
    if (!timestamp) return '';
    try {
        return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
        return '';
    }
}

function renderAvatarInto(container, displayName, imageUrl) {
    const fallbackInitial = (displayName || 'U').charAt(0).toUpperCase() || 'U';
    if (
        imageUrl &&
        (/^https?:\/\//i.test(imageUrl) ||
            imageUrl.startsWith('/api/avatars/') ||
            imageUrl.startsWith('/assets/avatars/'))
    ) {
        const img = document.createElement('img');
        img.src = imageUrl;
        img.alt = '';
        img.addEventListener('error', () => {
            container.textContent = fallbackInitial;
        });
        container.replaceChildren(img);
    } else {
        container.textContent = fallbackInitial;
    }
}

function updatePresetAvatarSelection(imageUrl) {
    if (!dom.presetAvatarsGrid) return;
    for (const btn of dom.presetAvatarsGrid.querySelectorAll('.preset-avatar-btn')) {
        btn.classList.toggle('selected', btn.dataset.avatar === imageUrl);
    }
}

function updateAccountUI({ state, message, user, lastSyncAt }) {
    dom.syncDot.dataset.state = state;
    dom.syncStatusText.dataset.state = state;
    dom.accountStatusBanner.dataset.state = state;

    const isSignedIn = Boolean(user);
    const editingProfile = isSignedIn && !dom.authEditProfileView.hidden;
    dom.authSignedOutView.hidden = isSignedIn;
    dom.authSignedInView.hidden = !isSignedIn || editingProfile;
    if (isSignedIn) {
        dom.authResetView.hidden = true;
    } else {
        dom.authEditProfileView.hidden = true;
    }

    if (user) {
        const displayName = user.name || user.email || 'Account';
        const firstName = displayName.split(/\s+/)[0];
        dom.accountBtnLabel.textContent = firstName.slice(0, 14);
        dom.accountUserName.textContent = displayName;
        dom.accountUserEmail.textContent = user.email || '';

        renderAvatarInto(dom.userAvatarBadge, displayName, user.image);
        renderAvatarInto(dom.profileAvatarPreview, displayName, user.image);
        updatePresetAvatarSelection(user.image || '');
    } else {
        dom.accountBtnLabel.textContent = 'Sign In';
    }

    if (state === 'synced' && lastSyncAt) {
        const timeStr = formatSyncTime(lastSyncAt);
        dom.syncStatusText.textContent = timeStr ? `Synced ${timeStr}` : 'Synced';
        dom.accountStatusBanner.textContent = timeStr ? `Synced to cloud at ${timeStr}.` : 'Synced to cloud.';
    } else if (state === 'syncing') {
        dom.syncStatusText.textContent = 'Syncing...';
        dom.accountStatusBanner.textContent = message;
    } else if (state === 'error' || state === 'offline') {
        dom.syncStatusText.textContent = state === 'offline' ? 'Offline' : 'Sync error';
        dom.accountStatusBanner.textContent = message;
    } else if (isSignedIn) {
        dom.syncStatusText.textContent = 'Signed in';
        dom.accountStatusBanner.textContent = 'Signed in and ready to sync.';
    } else {
        dom.syncStatusText.textContent = 'Local only';
        dom.accountStatusBanner.textContent =
            message && message !== 'Local only'
                ? message
                : 'Not signed in. Notes are saved locally on this device.';
    }
}

const neonSync = createNeonSyncManager({
    store,
    todosStore,
    tagsStore,
    templatesStore,
    onNotesUpdated: () => refreshAfterExternalChange('Updated from cloud'),
    onTodosUpdated: () => {
        renderTodosList();
        checkDueReminders();
    },
    onLibraryUpdated: refreshLibraryUI,
    beforeMerge: flushPendingSave,
    confirmDiscard,
    onStatusChange: updateAccountUI,
});

function refreshLibraryUI() {
    renderTagSelectors();
    renderNotesList();
    if (activeToolDialog === dom.tagsDialog) renderTagsManageList();
    if (activeToolDialog === dom.templatesDialog) renderTemplatesList();
}

function confirmDiscard(reason) {
    const question =
        reason === 'user-switch'
            ? 'This device still has changes from another account that never reached the cloud. ' +
              'Continuing removes them from this device and downloads a backup file first.\n\nContinue?'
            : 'Some changes could not be uploaded to the cloud. ' +
              'Signing out removes them from this device and downloads a backup file first.\n\nSign out anyway?';
    if (!window.confirm(question)) return false;
    exportBackup();
    return true;
}

function formatReminderLabel(dueAt) {
    if (!dueAt) return '';
    try {
        const d = new Date(dueAt);
        const now = new Date();
        const sameDay =
            d.getFullYear() === now.getFullYear() &&
            d.getMonth() === now.getMonth() &&
            d.getDate() === now.getDate();
        const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        if (sameDay) return `Today, ${time}`;
        const datePart = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
        return `${datePart}, ${time}`;
    } catch {
        return '';
    }
}

function toDateTimeLocalValue(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function updateTasksBadge() {
    if (!dom.tasksBadge) return;
    const count = todosStore.getActiveCount();
    dom.tasksBadge.textContent = String(count);
    dom.tasksBadge.hidden = count === 0;
}

function renderTodosList() {
    if (!dom.todosList) return;
    updateTasksBadge();
    showNextReminder();

    const items = todosStore.getTodos(todoFilter);
    const fragment = document.createDocumentFragment();

    if (items.length === 0) {
        fragment.appendChild(
            createEmptyState(
                todoFilter === 'done'
                    ? { icon: 'tasks', title: 'No completed tasks' }
                    : { icon: 'tasks', title: 'No tasks yet', text: 'Add one above, or select text in a note.' }
            )
        );
        dom.todosList.replaceChildren(fragment);
        return;
    }

    const now = Date.now();
    for (const item of items) {
        const li = document.createElement('li');
        li.className = item.completed ? 'todo-item completed' : 'todo-item';

        if (editingTodoId === item.id) {
            const form = document.createElement('form');
            form.className = 'todo-edit-form';
            form.dataset.todoEditForm = item.id;

            const textInput = document.createElement('input');
            textInput.type = 'text';
            textInput.className = 'input todo-edit-text';
            textInput.maxLength = 300;
            textInput.required = true;
            textInput.value = item.text;
            textInput.setAttribute('aria-label', 'Edit task text');

            const dueInput = document.createElement('input');
            dueInput.type = 'datetime-local';
            dueInput.className = 'input todo-due-input';
            dueInput.value = toDateTimeLocalValue(item.dueAt);
            dueInput.setAttribute('aria-label', 'Edit reminder time');

            const actions = document.createElement('div');
            actions.className = 'todo-edit-actions';

            const saveBtn = document.createElement('button');
            saveBtn.type = 'submit';
            saveBtn.className = 'btn btn-sm';
            saveBtn.textContent = 'Save';

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'btn btn-secondary btn-sm';
            cancelBtn.dataset.todoEditCancel = item.id;
            cancelBtn.textContent = 'Cancel';

            actions.appendChild(saveBtn);
            actions.appendChild(cancelBtn);
            form.appendChild(textInput);
            form.appendChild(dueInput);
            form.appendChild(actions);
            li.appendChild(form);
            fragment.appendChild(li);
            continue;
        }

        const check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'todo-check';
        check.checked = item.completed;
        check.dataset.todoToggle = item.id;
        check.setAttribute('aria-label', `Mark "${item.text}" complete`);

        const body = document.createElement('div');
        body.className = 'todo-body';

        const textSpan = document.createElement('span');
        textSpan.className = 'todo-text';
        textSpan.dataset.todoTextId = item.id;
        textSpan.textContent = item.text;
        body.appendChild(textSpan);

        if (item.dueAt) {
            const badge = document.createElement('span');
            const isOverdue = !item.completed && item.dueAt <= now;
            badge.className = isOverdue ? 'todo-due-badge overdue' : 'todo-due-badge';
            const label = formatReminderLabel(item.dueAt);
            badge.textContent = isOverdue ? `Overdue • ${label}` : label;
            body.appendChild(badge);
        }

        const actions = document.createElement('div');
        actions.className = 'todo-item-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'note-action-btn';
        editBtn.dataset.todoEdit = item.id;
        editBtn.setAttribute('aria-label', `Edit "${item.text}"`);
        editBtn.title = 'Edit task';
        editBtn.appendChild(createIcon('pencil'));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'note-action-btn delete';
        delBtn.dataset.todoDelete = item.id;
        delBtn.setAttribute('aria-label', `Delete "${item.text}"`);
        delBtn.title = 'Delete task';
        delBtn.appendChild(
            createIcon('trash')
        );

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);

        li.appendChild(check);
        li.appendChild(body);
        li.appendChild(actions);
        fragment.appendChild(li);
    }

    dom.todosList.replaceChildren(fragment);
    if (editingTodoId) {
        const activeInput = dom.todosList.querySelector('.todo-edit-text');
        if (activeInput) activeInput.focus();
    }
}

function undoTodos(ids) {
    todosStore.restoreTodos(ids);
    renderTodosList();
    scheduleAutoSync(400);
}

function setTasksDrawerOpen(open) {
    dom.tasksDrawer.hidden = !open;
    dom.workspace.classList.toggle('tasks-open', open);
    dom.tasksBtn.setAttribute('aria-expanded', String(open));
    updateNotificationButton();
    if (open) {
        renderTodosList();
        dom.todoTextInput.focus();
    }
}

function updateNotificationButton() {
    if (!dom.enableAlertsBtn) return;
    const supported = typeof Notification !== 'undefined';
    dom.enableAlertsBtn.hidden = !(supported && Notification.permission === 'default');
}

/** Show one reminder at a time, skipping those that were done, deleted or moved in the meantime. */
function showNextReminder() {
    const due = todosStore.getTodos('active').filter((t) => t.dueAt !== null && t.dueAt <= Date.now());
    const find = (id) => due.find((t) => t.id === id);
    waitingReminderIds = waitingReminderIds.filter(find);
    if (!find(activeReminderId)) activeReminderId = waitingReminderIds.shift() ?? null;
    dom.reminderToast.hidden = activeReminderId === null;
    if (activeReminderId !== null) dom.reminderToastText.textContent = find(activeReminderId).text;
}

function notifyReminder(todo) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
            new Notification('Notepad Reminder', {
                body: todo.text,
                icon: 'assets/icon-192.png',
            });
        } catch {
            // Ignore browser notification errors
        }
    }
}

function checkDueReminders() {
    const dueList = todosStore.getDueReminders();
    if (dueList.length === 0) return;

    for (const todo of dueList) {
        todosStore.markNotified(todo.id);
        if (todo.id !== activeReminderId && !waitingReminderIds.includes(todo.id)) waitingReminderIds.push(todo.id);
        notifyReminder(todo);
    }
    renderTodosList();
    scheduleAutoSync(400);
}

/** Sync soon. If the app was opened offline, check first who is signed in; that check also syncs. */
function scheduleAutoSync(delayMs = 1500) {
    const canSync = neonSync.getUser() && neonSync.getConfig().autoSync;
    if (!canSync && !neonSync.needsSessionCheck()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
        if (neonSync.needsSessionCheck()) neonSync.restoreSession();
        else neonSync.syncNow();
    }, delayMs);
}

function setSaveChip(state) {
    dom.saveChip.dataset.state = state;
    dom.saveChipLabel.textContent = { saved: 'Saved', saving: 'Saving…', error: 'Not saved' }[state];
    dom.saveStatus.classList.toggle('status-error', state === 'error');
}

function persistActiveContent() {
    const ok = store.updateActiveContent(getEditorStoredContent());
    if (!ok && !storageFailed) {
        toast.show({
            message: 'Not saved: browser storage is full or blocked.',
            actionLabel: 'Export backup',
            onAction: exportBackup,
            kind: 'error',
            duration: 20000,
        });
    }
    storageFailed = !ok;
    dom.saveStatus.textContent = ok
        ? 'Saved locally'
        : 'NOT SAVED: browser storage is full or blocked. Export a backup.';
    setSaveChip(ok ? 'saved' : 'error');
    renderNotesList();
    scheduleAutoSync(1500);
}

function scheduleSave() {
    dom.saveStatus.textContent = 'Saving...';
    setSaveChip('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        saveTimer = null;
        persistActiveContent();
    }, 250);
}

function flushPendingSave() {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        persistActiveContent();
    }
}

const search = createSearchController({
    getEditor: getActiveEditorElement,
    backdrop: dom.waBackdrop,
    elements: {
        dialog: document.getElementById('searchDialog'),
        header: document.getElementById('searchHeader'),
        closeBtn: document.getElementById('closeSearchBtn'),
        searchInput: document.getElementById('searchInput'),
        replaceInput: document.getElementById('replaceInput'),
        matchCase: document.getElementById('matchCase'),
        wholeWord: document.getElementById('wholeWord'),
        matchInfo: document.getElementById('matchInfo'),
        prevMatchBtn: document.getElementById('prevMatchBtn'),
        nextMatchBtn: document.getElementById('nextMatchBtn'),
        replaceBtn: document.getElementById('replaceBtn'),
        replaceAllBtn: document.getElementById('replaceAllBtn'),
    },
    onContentChange: () => {
        updateStats();
        scheduleSave();
    },
    onCursorChange: updateCursorPosition,
});

/** Clean HTML that was pasted or dropped, and insert it at the cursor. */
function insertOutsideHtml(html) {
    document.execCommand('insertHTML', false, sanitizePastedHtml(html));
    updateStats();
    updateToolbarState();
    scheduleSave();
}

function caretRangeAt(x, y) {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
    const position = document.caretPositionFromPoint?.(x, y);
    if (!position) return null;
    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    return range;
}

function insertTextAtCursor(text) {
    if (formatMode === 'whatsapp') {
        const pos = dom.waEditor.selectionStart;
        const end = dom.waEditor.selectionEnd;
        replaceEditorText(
            dom.waEditor,
            dom.waEditor.value.slice(0, pos) + text + dom.waEditor.value.slice(end)
        );
        dom.waEditor.setSelectionRange(pos + text.length, pos + text.length);
        return;
    }
    restoreEditorSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && dom.editor.contains(sel.anchorNode)) {
        try {
            document.execCommand('insertText', false, text);
            saveEditorSelection();
            return;
        } catch {
            // Fall through
        }
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
    } else {
        dom.editor.innerHTML += plainTextToRichHtml(text);
    }
    saveEditorSelection();
}

function transformCase(mode) {
    if (formatMode === 'whatsapp') {
        const text = dom.waEditor.value;
        const start = dom.waEditor.selectionStart;
        const end = dom.waEditor.selectionEnd;
        const hasSelection = start !== end;
        const target = hasSelection ? text.slice(start, end) : text;
        const converted = convertTextCase(target, mode);
        const scrollTop = dom.waEditor.scrollTop;
        if (hasSelection) {
            replaceEditorText(dom.waEditor, text.slice(0, start) + converted + text.slice(end));
            dom.waEditor.setSelectionRange(start, start + converted.length);
        } else {
            replaceEditorText(dom.waEditor, converted);
        }
        dom.waEditor.scrollTop = scrollTop;
        dom.waEditor.focus();
        updateStats();
        scheduleSave();
        if (isPreviewMode) refreshPreview();
        if (search.isOpen()) search.refresh();
        return;
    }

    restoreEditorSelection();
    const sel = window.getSelection();
    const hasSelection = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed && dom.editor.contains(sel.anchorNode));
    const indexed = indexEditorText(dom.editor);
    const range = hasSelection ? sel.getRangeAt(0) : null;
    const start = range ? offsetOfPoint(indexed, range.startContainer, range.startOffset) : 0;
    const end = range ? offsetOfPoint(indexed, range.endContainer, range.endOffset) : indexed.text.length;
    const converted = convertTextCase(indexed.text.slice(start, end), mode);
    // A few letters change length (ß becomes SS); then each piece is converted on its own
    const sameLength = converted.length === end - start;

    // Piece by piece, so paragraphs and formatting stay as they are
    changingCase = true;
    try {
        for (const seg of indexed.segments.toReversed()) {
            const from = Math.max(start, seg.start);
            const to = Math.min(end, seg.end);
            if (from >= to || seg.node.nodeType !== Node.TEXT_NODE) continue;
            const before = indexed.text.slice(from, to);
            const after = sameLength
                ? converted.slice(from - start, to - start)
                : convertTextCase(before, mode);
            if (after === before) continue;
            const piece = createRangeForOffsets(indexEditorText(dom.editor).segments, from, to);
            if (piece) replaceRangeText(dom.editor, piece, after);
        }
    } finally {
        changingCase = false;
    }
    if (hasSelection && sameLength) {
        const again = createRangeForOffsets(indexEditorText(dom.editor).segments, start, end);
        if (again) {
            sel.removeAllRanges();
            sel.addRange(again);
        }
    }
    saveEditorSelection();
    dom.editor.focus();
    updateStats();
    scheduleSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
}

function downloadBlob(content, filename, mimeType = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveFile() {
    const active = store.getActiveNote();
    const suggested = sanitizeFilename(active ? active.title : 'document');
    const inputName = window.prompt('Enter filename:', suggested);
    if (inputName === null) return;

    downloadBlob(getEditorPlainText(), sanitizeFilename(inputName));
}

function exportWordDoc() {
    const active = store.getActiveNote();
    const title = active ? active.title : 'Document';
    const base = sanitizeFilename(title).replace(/\.txt$/i, '') || 'document';
    const content =
        formatMode === 'whatsapp'
            ? `${RICH_DOC_PREFIX}${whatsAppToRichHtml(dom.waEditor.value)}`
            : getEditorStoredContent();
    const docHtml = richToWordDocHtml(title, content);
    downloadBlob(docHtml, `${base}.doc`, 'application/msword;charset=utf-8');
}

function clearText() {
    if (!getEditorPlainText() && !dom.editor.querySelector('hr')) {
        getActiveEditorElement().focus();
        return;
    }
    if (!window.confirm('Clear all text in this note?')) return;
    const noteId = store.getActiveNote().id;
    const content = getEditorStoredContent();

    if (formatMode === 'whatsapp') {
        replaceEditorText(dom.waEditor, '');
    } else {
        dom.editor.innerHTML = '<p><br></p>';
        savedEditorRange = null;
    }
    hideFormatPill();
    updateStats();
    updateToolbarState();
    scheduleSave();
    flushPendingSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
    getActiveEditorElement().focus();
    showUndo('Note cleared', () => undoClear(noteId, content), 'clear');
}

function createNewNote() {
    flushPendingSave();
    setSidebarTab('notes');
    store.createNote();
    dom.noteFilterInput.value = '';
    dom.tagFilterSelect.value = '';
    loadActiveNoteIntoEditor();
    dom.saveStatus.textContent = 'New note created';
    scheduleAutoSync(400);
    if (isCompactViewport()) {
        setSidebarOpen(false, false);
    }
    getActiveEditorElement().focus();
}

async function importNoteFile(file) {
    if (!file) return;
    const text = await file.text();
    const baseTitle = file.name.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Imported Note';
    flushPendingSave();
    const created = store.createNote(baseTitle, text, { requireSave: true });
    if (!created) {
        const message = `"${file.name}" is too large to store in this browser, so it was not imported.`;
        dom.saveStatus.textContent = message;
        window.alert(message);
        return;
    }
    setSidebarTab('notes');
    loadActiveNoteIntoEditor();
    dom.saveStatus.textContent = `Imported "${file.name}"`;
    scheduleAutoSync(400);
}

function showUndo(message, onUndo, tag = '') {
    toast.show({
        message,
        actionLabel: 'Undo',
        onAction: () => {
            onUndo();
            // The button that had the focus is gone; on phones this would open the keyboard
            if (document.activeElement === document.body && !activeToolDialog && !isCompactViewport()) {
                getActiveEditorElement().focus();
            }
        },
        tag,
    });
}

function undoDelete(noteId, { wasActive, wasPinned }) {
    flushPendingSave();
    const openId = store.getActiveNote().id;
    if (!store.restoreNote(noteId)) {
        toast.show({ message: 'That note is no longer in Trash', kind: 'error' });
        return;
    }
    if (wasPinned) store.togglePin(noteId);
    // Stay on the note that is open now, unless the deleted one was open before
    if (!wasActive) store.selectNote(openId);
    setSidebarTab('notes');
    loadActiveNoteIntoEditor();
    dom.saveStatus.textContent = 'Note restored';
    scheduleAutoSync(400);
}

function undoClear(noteId, content) {
    flushPendingSave();
    if (!store.selectNote(noteId)) {
        toast.show({ message: 'That note was deleted', kind: 'error' });
        return;
    }
    loadActiveNoteIntoEditor();
    setEditorStoredContent(content);
    updateStats();
    updateToolbarState();
    persistActiveContent();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
    dom.saveStatus.textContent = 'Text restored';
    getActiveEditorElement().focus();
}

function handleNoteListClick(e) {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
        const { action, noteId } = actionBtn.dataset;

        if (action === 'restore') {
            flushPendingSave();
            store.restoreNote(noteId);
            setSidebarTab('notes');
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Note restored';
            scheduleAutoSync(400);
            return;
        }

        if (action === 'purge') {
            if (purgeArmedId !== noteId) {
                armPurge(noteId);
                return;
            }
            clearTimeout(purgeTimer);
            purgeArmedId = null;
            flushPendingSave();
            store.purgeNote(noteId);
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Note deleted permanently';
            scheduleAutoSync(400);
            return;
        }

        const target = store.getNotes().find((n) => n.id === noteId);
        if (!target) return;

        if (action === 'pin') {
            store.togglePin(noteId);
            renderNotesList();
            scheduleAutoSync(400);
            return;
        }

        if (action === 'rename') {
            const nextTitle = window.prompt('Rename note:', target.title);
            if (nextTitle === null) return;
            store.renameNote(noteId, nextTitle);
            if (store.getActiveNote().id === noteId) {
                dom.noteTitleInput.value = store.getActiveNote().title;
            }
            renderNotesList();
            scheduleAutoSync(400);
            return;
        }

        if (action === 'delete') {
            flushPendingSave();
            const wasActive = store.getActiveNote().id === noteId;
            const wasPinned = target.pinned;
            store.deleteNote(noteId);
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Moved to Trash';
            scheduleAutoSync(400);
            showUndo(`"${target.title}" moved to Trash`, () => undoDelete(noteId, { wasActive, wasPinned }));
            return;
        }
    }

    const selectBtn = e.target.closest('[data-note-id]');
    if (!selectBtn || sidebarTab === 'trash') return;

    flushPendingSave();
    store.selectNote(selectBtn.dataset.noteId);
    loadActiveNoteIntoEditor();
    if (isCompactViewport()) {
        setSidebarOpen(false, false);
    }
    getActiveEditorElement().focus();
}

// More menu & Tool Dialogs
function setMoreMenuOpen(open) {
    dom.moreMenuBtn.setAttribute('aria-expanded', String(open));
    dom.moreMenu.hidden = !open;
    dom.moreMenu.querySelector('[data-tool="voice"]').hidden = dom.voiceBtn.hidden;
}

function closeToolDialog() {
    if (!activeToolDialog) return;
    const dialog = activeToolDialog;
    activeToolDialog = null;
    dom.toolBackdrop.hidden = true;
    closeModal(dialog);
}

function openToolDialog(dialog) {
    closeAccountDialog();
    closeToolDialog();
    setMoreMenuOpen(false);
    activeToolDialog = dialog;
    dom.toolBackdrop.hidden = false;
    openModal(dialog);
}

function syncColorInputs() {
    const p = prefs.get();
    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const defaults = {
        light: { bg: '#ffffff', text: '#171a21' },
        dark: { bg: '#161a20', text: '#eceef2' },
        cmd: { bg: '#070d08', text: '#39ff7a' },
    }[theme] || { bg: '#ffffff', text: '#171a21' };

    dom.prefBgColor.value = p.customBg || defaults.bg;
    dom.prefTextColor.value = p.customText || defaults.text;

    const fragment = document.createDocumentFragment();
    for (const preset of EDITOR_COLOR_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-preset-chip';
        if (p.customBg === preset.bg && p.customText === preset.text) {
            btn.classList.add('active');
        }
        btn.dataset.presetBg = preset.bg;
        btn.dataset.presetText = preset.text;
        btn.style.backgroundColor = preset.bg;
        btn.style.color = preset.text;

        const dot = document.createElement('span');
        dot.className = 'color-preset-dot';
        dot.style.backgroundColor = preset.text;
        const label = document.createElement('span');
        label.textContent = preset.label;
        btn.append(dot, label);
        fragment.appendChild(btn);
    }
    dom.colorPresetGrid.replaceChildren(fragment);
}

function setNarrow(narrow) {
    prefs.update({ narrow });
    dom.widthBtn.setAttribute('aria-pressed', String(narrow));
    updateFormatPillPosition();
}

function openSettingsDialog() {
    const p = prefs.get();
    dom.prefTheme.value = document.documentElement.getAttribute('data-theme') || 'light';
    dom.prefFontSize.value = p.fontSize;
    dom.prefMono.checked = p.mono;
    dom.prefZen.checked = p.zen;
    dom.prefNarrow.checked = p.narrow;
    syncColorInputs();
    openToolDialog(dom.settingsDialog);
}

function renderTemplatesList() {
    const list = templatesStore.getTemplates();
    const fragment = document.createDocumentFragment();
    for (const tpl of list) {
        const li = document.createElement('li');
        li.className = 'note-item';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'command-item';
        btn.dataset.insertTemplate = tpl.id;

        const nameSpan = document.createElement('span');
        nameSpan.textContent = tpl.name;
        const meta = document.createElement('span');
        meta.className = 'command-meta';
        meta.textContent = tpl.builtin ? 'Built-in' : 'Custom';
        btn.appendChild(nameSpan);
        btn.appendChild(meta);
        li.appendChild(btn);

        if (!tpl.builtin) {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'note-action-btn delete';
            del.dataset.deleteTemplate = tpl.id;
            del.title = 'Delete template';
            del.appendChild(createIcon('trash'));
            li.appendChild(del);
        }

        fragment.appendChild(li);
    }
    dom.templatesList.replaceChildren(fragment);
}

function openTemplatesDialog() {
    renderTemplatesList();
    dom.newTemplateNameInput.value = '';
    openToolDialog(dom.templatesDialog);
}

function renderTagsManageList() {
    const tags = tagsStore.getTags();
    const notes = store.getAllNotesRaw().filter((n) => !n.deletedAt);
    const fragment = document.createDocumentFragment();

    if (tags.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'notes-empty';
        empty.textContent = 'No tags yet. Create one above.';
        fragment.appendChild(empty);
        dom.tagsManageList.replaceChildren(fragment);
        return;
    }

    for (const tag of tags) {
        const li = document.createElement('li');
        li.className = 'tag-manage-row';

        const info = document.createElement('div');
        info.className = 'tag-manage-info';

        const pill = document.createElement('span');
        pill.className = 'note-tag-pill';
        pill.textContent = tag.name;
        pill.style.setProperty('--tag-color', tag.color);

        const count = notes.filter((n) => (n.tag || '').toLowerCase() === tag.id).length;
        const meta = document.createElement('span');
        meta.className = 'command-meta';
        meta.textContent = `${count} ${count === 1 ? 'note' : 'notes'}`;

        info.append(pill, meta);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger-outline btn-sm';
        delBtn.dataset.deleteTag = tag.id;
        delBtn.textContent = 'Delete';

        li.append(info, delBtn);
        fragment.appendChild(li);
    }
    dom.tagsManageList.replaceChildren(fragment);
}

function openTagsDialog() {
    renderTagsManageList();
    dom.newTagNameInput.value = '';
    openToolDialog(dom.tagsDialog);
    dom.newTagNameInput.focus();
}

function openShareDialog() {
    dom.shareLinkBox.hidden = true;
    dom.shareStatusBanner.hidden = true;
    openToolDialog(dom.shareDialog);
}

function openAiDialog() {
    dom.aiStatusText.textContent = 'Choose an assistant action for the active note:';
    dom.aiResultOutput.value = '';
    dom.aiApplyBtn.hidden = true;
    dom.aiInsertBtn.hidden = true;
    dom.aiAddTasksBtn.hidden = true;
    lastAiTasks = [];
    openToolDialog(dom.aiDialog);
}

function renderCommandPalette(query = '') {
    const q = query.trim().toLowerCase();
    const actions = [
        { label: 'New Note', meta: 'Action', run: createNewNote },
        { label: 'Format Mode: Text / Document (Word & Docs)', meta: 'Mode', run: () => setFormatMode('doc', { focus: true }) },
        { label: 'Format Mode: WhatsApp (*bold* _italic_)', meta: 'Mode', run: () => setFormatMode('whatsapp', { focus: true }) },
        { label: 'Toggle Preview (WhatsApp)', meta: 'View', run: () => setPreviewMode(!isPreviewMode) },
        { label: 'Toggle To-Do & Reminders', meta: 'Panel', run: () => setTasksDrawerOpen(dom.tasksDrawer.hidden) },
        { label: 'Theme: Command Line (CMD)', meta: 'Theme', run: () => setTheme('cmd') },
        { label: 'Theme: Dark Mode', meta: 'Theme', run: () => setTheme('dark') },
        { label: 'Theme: Light Mode', meta: 'Theme', run: () => setTheme('light') },
        { label: 'Reset Editor Colors', meta: 'Theme', run: () => prefs.update({ customBg: '', customText: '' }) },
        { label: 'Toggle Focus / Zen Mode', meta: 'View', run: () => prefs.update({ zen: !prefs.get().zen }) },
        { label: 'Toggle Narrow Text Column', meta: 'View', run: () => setNarrow(!prefs.get().narrow) },
        { label: 'Editor Settings', meta: 'Preferences', run: openSettingsDialog },
        { label: 'WhatsApp Templates', meta: 'Insert', run: openTemplatesDialog },
        { label: 'Manage Tags (Create / Delete)', meta: 'Tags', run: openTagsDialog },
        { label: 'Share Note Link', meta: 'Share', run: openShareDialog },
        { label: 'AI Rewrite & Summary', meta: 'Assistant', run: openAiDialog },
        { label: 'Import .txt / .md File', meta: 'File', run: () => dom.importNoteInput.click() },
        { label: 'Export as Word (.doc)', meta: 'Word', run: exportWordDoc },
        { label: 'Search & Replace', meta: 'Ctrl+F', run: () => search.open(false) },
    ];

    const notes = store.getNotes().map((n) => ({
        label: n.title,
        meta: n.tag ? `Note • ${n.tag}` : 'Note',
        run: () => {
            flushPendingSave();
            setSidebarTab('notes');
            store.selectNote(n.id);
            loadActiveNoteIntoEditor();
        },
    }));

    const combined = [...actions, ...notes].filter((item) =>
        !q || item.label.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q)
    );

    commandItems = combined.slice(0, 15);
    const fragment = document.createDocumentFragment();
    commandItems.forEach((item, index) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = `commandItem${index}`;
        btn.className = 'command-item';
        btn.tabIndex = -1;
        btn.setAttribute('role', 'option');
        const span = document.createElement('span');
        span.textContent = item.label;
        const meta = document.createElement('span');
        meta.className = 'command-meta';
        meta.textContent = item.meta;
        btn.append(span, meta);
        btn.addEventListener('click', () => runCommand(index));
        li.appendChild(btn);
        fragment.appendChild(li);
    });
    if (commandItems.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'notes-empty';
        empty.textContent = 'No matching commands or notes';
        fragment.appendChild(empty);
    }
    dom.commandList.replaceChildren(fragment);
    highlightCommand(0);
}

function highlightCommand(index) {
    const count = commandItems.length;
    commandIndex = count > 0 ? (index + count) % count : 0;
    dom.commandList.querySelectorAll('.command-item').forEach((btn, i) => {
        const selected = i === commandIndex;
        btn.classList.toggle('selected', selected);
        btn.setAttribute('aria-selected', String(selected));
        if (selected) btn.scrollIntoView({ block: 'nearest' });
    });
    if (count > 0) dom.commandInput.setAttribute('aria-activedescendant', `commandItem${commandIndex}`);
    else dom.commandInput.removeAttribute('aria-activedescendant');
}

function runCommand(index) {
    const item = commandItems[index];
    if (!item) return;
    closeToolDialog();
    item.run();
}

function openCommandPalette() {
    dom.commandInput.value = '';
    openToolDialog(dom.commandDialog);
    renderCommandPalette('');
    dom.commandInput.focus();
}

function openAccountDialog() {
    const cfg = neonSync.getConfig();
    dom.autoSyncCheckbox.checked = cfg.autoSync;
    const user = neonSync.getUser();
    if (user) {
        dom.authEditProfileView.hidden = true;
        dom.authSignedInView.hidden = false;
    } else {
        dom.authSignedOutView.hidden = false;
        dom.authResetView.hidden = true;
    }

    closeToolDialog();
    if (!dom.accountDialog.hidden) return;
    dom.accountBackdrop.hidden = false;
    openModal(dom.accountDialog);
}

function closeAccountDialog() {
    if (dom.accountDialog.hidden) return;
    dom.accountBackdrop.hidden = true;
    closeModal(dom.accountDialog);
}

function setAuthBusy(busy) {
    dom.googleLoginBtn.disabled = busy;
    dom.githubLoginBtn.disabled = busy;
    dom.emailSignInBtn.disabled = busy;
    dom.emailSignUpBtn.disabled = busy;
    dom.forgotPasswordBtn.disabled = busy;
    dom.sendResetCodeBtn.disabled = busy;
    dom.confirmResetPasswordBtn.disabled = busy;
    dom.backToSignInBtn.disabled = busy;
    dom.syncNowBtn.disabled = busy;
    dom.signOutBtn.disabled = busy;
    dom.deleteAccountBtn.disabled = busy;
    dom.editProfileBtn.disabled = busy;
    dom.uploadAvatarBtn.disabled = busy;
    dom.removeAvatarBtn.disabled = busy;
    dom.saveProfileBtn.disabled = busy;
    dom.backFromProfileBtn.disabled = busy;
    dom.changePasswordBtn.disabled = busy;
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

async function prepareAvatarPayload(file) {
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
    if (!allowed.has(file.type)) {
        throw new Error('Please choose a PNG, JPEG, WebP, or GIF image.');
    }

    if (file.type === 'image/gif' && file.size <= 500 * 1024) {
        return {
            contentType: 'image/gif',
            dataBase64: arrayBufferToBase64(await file.arrayBuffer()),
        };
    }

    const objectUrl = URL.createObjectURL(file);
    try {
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Could not read selected image.'));
            el.src = objectUrl;
        });

        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const blob =
            (await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))) ||
            (await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85)));
        if (!blob) {
            throw new Error('Could not process image.');
        }

        return {
            contentType: blob.type || 'image/jpeg',
            dataBase64: arrayBufferToBase64(await blob.arrayBuffer()),
        };
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

async function runAuthAction(action) {
    setAuthBusy(true);
    try {
        await action();
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Authentication failed.';
        dom.accountStatusBanner.dataset.state = 'error';
        dom.accountStatusBanner.textContent = message;
    } finally {
        setAuthBusy(false);
    }
}

function exportBackup() {
    flushPendingSave();
    const payload = JSON.stringify(
        {
            version: 3,
            exportedAt: new Date().toISOString(),
            notes: store.getAllNotesRaw(),
            todos: todosStore.getAllTodosRaw(),
            tags: tagsStore.getTags(),
            templates: templatesStore.getCustomTemplates(),
        },
        null,
        2
    );
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadBlob(payload, `notepad-backup-${dateTag}.json`, 'application/json;charset=utf-8');
}

async function importBackupFile(file) {
    if (!file) return;
    try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.notes) ? parsed.notes : null;
        if (!list) {
            dom.accountStatusBanner.dataset.state = 'error';
            dom.accountStatusBanner.textContent = 'Invalid backup file format.';
            return;
        }
        flushPendingSave();
        const { saved } = store.importNotes(list);
        let allSaved = saved;
        if (Array.isArray(parsed.todos)) allSaved = todosStore.importTodos(parsed.todos) && allSaved;
        if (Array.isArray(parsed.tags)) allSaved = tagsStore.importTags(parsed.tags) && allSaved;
        if (Array.isArray(parsed.templates)) {
            allSaved = templatesStore.importTemplates(parsed.templates) && allSaved;
        }
        renderTodosList();
        refreshAfterExternalChange('Backup imported');
        storageFailed = !allSaved;
        if (!allSaved) {
            dom.saveStatus.textContent = 'NOT SAVED: browser storage is full.';
            dom.accountStatusBanner.dataset.state = 'error';
            dom.accountStatusBanner.textContent =
                'The backup does not fit in this browser. Imported notes will be lost when you close this page unless they sync first.';
            scheduleAutoSync(400);
            return;
        }
        dom.accountStatusBanner.dataset.state = 'synced';
        dom.accountStatusBanner.textContent = 'Backup merged into your notes.';
        scheduleAutoSync(400);
    } catch {
        dom.accountStatusBanner.dataset.state = 'error';
        dom.accountStatusBanner.textContent = 'Could not read backup JSON file.';
    }
}

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol === 'file:') return;

    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('./sw.js')
            .then(() => {
                if (dom.saveStatus.textContent === 'Ready') {
                    dom.saveStatus.textContent = 'Offline ready';
                }
            })
            .catch(() => {});
    });
}

function bindEvents() {
    dom.sidebarToggleBtn.addEventListener('click', () => {
        const isOpen = dom.sidebarToggleBtn.getAttribute('aria-expanded') === 'true';
        setSidebarOpen(!isOpen);
    });

    dom.sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false, false));
    dom.notesTabBtn.addEventListener('click', () => setSidebarTab('notes'));
    dom.trashTabBtn.addEventListener('click', () => setSidebarTab('trash'));
    dom.emptyTrashBtn.addEventListener('click', () => {
        if (!emptyTrashArmed) {
            emptyTrashArmed = true;
            dom.emptyTrashBtn.textContent = 'Confirm?';
            emptyTrashTimer = setTimeout(resetEmptyTrashArm, 3500);
            return;
        }
        resetEmptyTrashArm();
        flushPendingSave();
        if (store.emptyTrash()) {
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Trash emptied';
            scheduleAutoSync(400);
        }
    });

    dom.newNoteBtn.addEventListener('click', createNewNote);
    dom.noteFilterInput.addEventListener('input', renderNotesList);
    dom.tagFilterSelect.addEventListener('change', renderNotesList);
    dom.notesList.addEventListener('click', handleNoteListClick);

    dom.noteTitleInput.addEventListener('input', () => {
        const active = store.getActiveNote();
        if (!active) return;
        store.renameNote(active.id, dom.noteTitleInput.value);
        renderNotesList();
        scheduleAutoSync(1000);
    });

    dom.noteTitleInput.addEventListener('blur', () => {
        const active = store.getActiveNote();
        if (!active) return;
        dom.noteTitleInput.value = active.title;
    });

    dom.noteTagSelect.addEventListener('change', () => {
        const active = store.getActiveNote();
        if (!active) return;
        if (dom.noteTagSelect.value === '__manage__') {
            dom.noteTagSelect.value = active.tag || '';
            openTagsDialog();
            return;
        }
        store.setTag(active.id, dom.noteTagSelect.value);
        renderNotesList();
        scheduleAutoSync(400);
    });

    // Formatting Mode Switcher + Toolbars (Text/Document vs WhatsApp)
    dom.formatModeGroup.addEventListener('click', (e) => {
        const modeBtn = e.target.closest('[data-format-mode]');
        if (!modeBtn) return;
        // The editor is hidden behind the preview, so go back to it first
        if (isPreviewMode) setPreviewMode(false);
        setFormatMode(modeBtn.dataset.formatMode, { convert: true, save: true, focus: true });
    });

    dom.waControls.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) e.preventDefault();
    });
    dom.waControls.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-wa-cmd]');
        if (!btn) return;
        applyWhatsAppSyntax(btn.dataset.waCmd);
    });

    dom.docToolbar.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) {
            e.preventDefault();
        } else {
            saveEditorSelection();
        }
    });
    dom.docToolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-doc-cmd]');
        if (!btn) return;
        execDocCommand(btn.dataset.docCmd);
    });
    dom.docBlockSelect.addEventListener('change', () => {
        const tag = dom.docBlockSelect.value || 'p';
        execDocCommand('formatBlock', tag);
    });
    dom.docFontSelect.addEventListener('change', () => {
        if (!dom.docFontSelect.value) {
            execDocCommand('fontName', 'inherit');
            return;
        }
        execDocCommand('fontName', dom.docFontSelect.value);
    });
    dom.docFontSizeSelect.addEventListener('change', () => {
        applyInlineFontSize(dom.docFontSizeSelect.value);
    });
    dom.docTextColorInput.addEventListener('input', () => {
        const color = dom.docTextColorInput.value;
        if (dom.docTextColorBar) dom.docTextColorBar.style.backgroundColor = color;
        execDocCommand('foreColor', color);
    });
    dom.docHighlightColorInput.addEventListener('input', () => {
        const color = dom.docHighlightColorInput.value;
        if (dom.docHighlightColorBar) dom.docHighlightColorBar.style.backgroundColor = color;
        execDocCommand('hiliteColor', color);
    });
    dom.docLinkBtn.addEventListener('click', insertLinkPrompt);
    dom.docClearFormatBtn.addEventListener('click', clearFormatting);

    dom.editor.addEventListener('input', () => {
        // Many small edits in a row: the page is updated once at the end
        if (changingCase || search.isReplacing()) return;
        toast.dismiss('clear');
        saveEditorSelection();
        updateStats();
        updateToolbarState();
        scheduleSave();
        updateFormatPillPosition();
        if (search.isOpen()) search.refresh();
    });

    dom.editor.addEventListener('paste', (e) => {
        const html = e.clipboardData?.getData('text/html');
        const text = e.clipboardData?.getData('text/plain');
        if (html) {
            e.preventDefault();
            insertOutsideHtml(html);
        } else if (typeof text === 'string') {
            e.preventDefault();
            document.execCommand('insertText', false, text);
            updateStats();
            scheduleSave();
        }
    });

    // The browser moves text dragged within the editor; anything from outside is cleaned like a paste
    let isInternalDrag = false;
    dom.editor.addEventListener('dragstart', () => {
        isInternalDrag = true;
    });
    dom.editor.addEventListener('dragend', () => {
        isInternalDrag = false;
    });
    dom.editor.addEventListener('drop', (e) => {
        const fromOutside = !isInternalDrag;
        isInternalDrag = false;
        const html = e.dataTransfer?.getData('text/html');
        if (!fromOutside || !html || e.dataTransfer.files.length > 0) return;
        e.preventDefault();
        dom.editor.focus();
        const range = caretRangeAt(e.clientX, e.clientY);
        if (range && dom.editor.contains(range.startContainer)) {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }
        insertOutsideHtml(html);
    });

    dom.editor.addEventListener('scroll', () => {
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('click', (e) => {
        const link = e.target.closest('a[href]');
        if (link && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            window.open(link.href, '_blank', 'noopener,noreferrer');
            return;
        }
        saveEditorSelection();
        updateCursorPosition();
        updateToolbarState();
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('mouseup', () => {
        saveEditorSelection();
        updateToolbarState();
        requestAnimationFrame(updateFormatPillPosition);
    });
    dom.editor.addEventListener('keyup', () => {
        saveEditorSelection();
        updateCursorPosition();
        updateToolbarState();
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('blur', (e) => {
        saveEditorSelection();
        if (e.relatedTarget && (dom.formatPill.contains(e.relatedTarget) || dom.docToolbar.contains(e.relatedTarget))) return;
        hideFormatPill();
    });

    document.addEventListener('selectionchange', () => {
        if (document.activeElement === dom.editor) {
            saveEditorSelection();
            updateCursorPosition();
            updateToolbarState();
            updateFormatPillPosition();
        } else if (document.activeElement === dom.waEditor) {
            updateCursorPosition();
            updateToolbarState();
            updateFormatPillPosition();
        }
    });

    dom.waEditor.addEventListener('input', () => {
        toast.dismiss('clear');
        updateStats();
        updateToolbarState();
        scheduleSave();
        updateFormatPillPosition();
        if (search.isOpen()) search.refresh();
    });

    dom.waEditor.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (dom.waEditor.selectionStart === dom.waEditor.selectionEnd) {
                const listUpdate = handleListEnter(dom.waEditor.value, dom.waEditor.selectionStart);
                if (listUpdate) {
                    e.preventDefault();
                    const scrollTop = dom.waEditor.scrollTop;
                    replaceEditorText(dom.waEditor, listUpdate.text);
                    dom.waEditor.setSelectionRange(listUpdate.cursor, listUpdate.cursor);
                    dom.waEditor.scrollTop = scrollTop;
                    updateStats();
                    scheduleSave();
                }
            }
        }
    });

    dom.waEditor.addEventListener('scroll', () => {
        search.syncScroll();
        updateFormatPillPosition();
    });
    dom.waEditor.addEventListener('click', () => {
        updateCursorPosition();
        updateFormatPillPosition();
    });
    dom.waEditor.addEventListener('mouseup', () => requestAnimationFrame(updateFormatPillPosition));
    dom.waEditor.addEventListener('keyup', () => {
        updateCursorPosition();
        updateFormatPillPosition();
    });
    dom.waEditor.addEventListener('select', updateFormatPillPosition);
    dom.waEditor.addEventListener('blur', (e) => {
        if (e.relatedTarget && (dom.formatPill.contains(e.relatedTarget) || dom.docToolbar.contains(e.relatedTarget))) return;
        hideFormatPill();
    });

    dom.formatPill.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.format-btn, .submenu-item')) {
            e.preventDefault();
        }
    });
    dom.formatPill.addEventListener('click', (e) => {
        const caseItem = e.target.closest('[data-case]');
        if (caseItem) {
            transformCase(caseItem.dataset.case);
            setPillCaseMenuOpen(false);
            updateFormatPillPosition();
            return;
        }
        if (e.target.closest('#pillCaseBtn')) {
            const isOpen = dom.pillCaseBtn.getAttribute('aria-expanded') === 'true';
            setPillCaseMenuOpen(!isOpen);
            return;
        }
        if (e.target.closest('#pillAddTaskBtn')) {
            let selected = '';
            if (formatMode === 'whatsapp') {
                selected = dom.waEditor.value.slice(dom.waEditor.selectionStart, dom.waEditor.selectionEnd).trim();
            } else {
                const sel = window.getSelection();
                selected = sel && dom.editor.contains(sel.anchorNode) ? sel.toString().trim() : '';
            }
            if (selected) {
                todosStore.addTodo({ text: selected });
                renderTodosList();
                scheduleAutoSync(400);
                dom.saveStatus.textContent = 'Added to Tasks';
                hideFormatPill();
            }
            return;
        }
        const btn = e.target.closest('[data-format]');
        if (!btn) return;
        setPillCaseMenuOpen(false);
        applyFormat(btn.dataset.format);
    });

    // Drag & drop .txt / .md import
    dom.editorStage.addEventListener('dragover', (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
            e.preventDefault();
            dom.dropOverlay.hidden = false;
        }
    });
    dom.editorStage.addEventListener('dragleave', (e) => {
        if (!dom.editorStage.contains(e.relatedTarget)) {
            dom.dropOverlay.hidden = true;
        }
    });
    dom.editorStage.addEventListener('drop', async (e) => {
        dom.dropOverlay.hidden = true;
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        if (!/\.(txt|md|markdown)$/i.test(file.name) && !file.type.startsWith('text/')) {
            dom.saveStatus.textContent = 'Drop a .txt or .md file';
            return;
        }
        await importNoteFile(file);
    });

    dom.exitZenBtn.addEventListener('click', () => {
        prefs.update({ zen: false });
    });

    dom.darkModeBtn.addEventListener('click', toggleTheme);
    dom.saveBtn.addEventListener('click', saveFile);
    dom.clearBtn.addEventListener('click', clearText);

    dom.searchBtn.addEventListener('click', () => {
        if (search.isOpen()) search.close();
        else search.open(false);
    });

    dom.previewBtn.addEventListener('click', () => setPreviewMode(!isPreviewMode));
    dom.exitPreviewBtn.addEventListener('click', () => setPreviewMode(false));

    document.getElementById('prevFindingBtn').addEventListener('click', () => goToFinding(-1));
    document.getElementById('nextFindingBtn').addEventListener('click', () => goToFinding(1));

    dom.copyWhatsAppBtn.addEventListener('click', async () => {
        try {
            const waText = stripHighlightMarkers(richToWhatsApp(getEditorStoredContent()));
            await navigator.clipboard.writeText(waText);
            dom.copyWhatsAppBtn.textContent = 'Copied!';
            setTimeout(() => {
                dom.copyWhatsAppBtn.textContent = 'Copy for WhatsApp';
            }, 1500);
        } catch {
            dom.saveStatus.textContent = 'Copy failed';
        }
    });

    // More menu & Tool dialogs
    dom.moreMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setMoreMenuOpen(dom.moreMenuBtn.getAttribute('aria-expanded') !== 'true');
    });

    dom.manageTagsBtn.addEventListener('click', openTagsDialog);
    dom.shareBtn.addEventListener('click', openShareDialog);
    dom.widthBtn.addEventListener('click', () => setNarrow(!prefs.get().narrow));
    dom.prefNarrow.addEventListener('change', () => setNarrow(dom.prefNarrow.checked));

    dom.createTagForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const created = tagsStore.addTag(dom.newTagNameInput.value, dom.newTagColorInput.value);
        if (!created) {
            dom.saveStatus.textContent = 'Tag already exists or name is empty';
            return;
        }
        dom.newTagNameInput.value = '';
        renderTagSelectors();
        renderTagsManageList();
        const active = store.getActiveNote();
        if (active && !active.tag) {
            store.setTag(active.id, created.id);
            renderTagSelectors();
            renderNotesList();
        }
        scheduleAutoSync(400);
        dom.saveStatus.textContent = `Tag "${created.name}" created`;
    });

    dom.tagsManageList.addEventListener('click', (e) => {
        const del = e.target.closest('[data-delete-tag]');
        if (!del) return;
        const tagId = del.dataset.deleteTag;
        const tag = tagsStore.getTags().find((t) => t.id === tagId);
        const taggedIds = store.getNotes().filter((n) => n.tag.toLowerCase() === tagId).map((n) => n.id);
        if (!tagsStore.deleteTag(tagId)) return;
        store.clearTag(tagId);
        if (dom.tagFilterSelect.value === tagId) {
            dom.tagFilterSelect.value = '';
        }
        renderTagSelectors();
        renderNotesList();
        renderTagsManageList();
        scheduleAutoSync(400);
        dom.saveStatus.textContent = 'Tag deleted';
        showUndo(`Tag "${tag.name}" deleted`, () => {
            tagsStore.importTags([tag]);
            for (const id of taggedIds) store.setTag(id, tagId);
            refreshLibraryUI();
            scheduleAutoSync(400);
        });
    });

    dom.moreMenu.addEventListener('click', (e) => {
        const item = e.target.closest('[data-tool]');
        if (!item) return;
        setMoreMenuOpen(false);
        const tool = item.dataset.tool;
        if (tool === 'command') openCommandPalette();
        else if (tool === 'settings') openSettingsDialog();
        else if (tool === 'templates') openTemplatesDialog();
        else if (tool === 'tags') openTagsDialog();
        else if (tool === 'share') openShareDialog();
        else if (tool === 'ai') openAiDialog();
        else if (tool === 'import') dom.importNoteInput.click();
        else if (tool === 'export-doc') exportWordDoc();
        else if (tool === 'clear') clearText();
        else if (tool === 'theme') toggleTheme();
        else if (tool === 'save') saveFile();
        else if (tool === 'voice') dom.voiceBtn.click();
    });

    dom.importNoteInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        await importNoteFile(file);
    });

    dom.toolBackdrop.addEventListener('click', closeToolDialog);
    for (const btn of document.querySelectorAll('[data-close-tool]')) {
        btn.addEventListener('click', closeToolDialog);
    }

    dom.commandInput.addEventListener('input', () => renderCommandPalette(dom.commandInput.value));
    dom.commandInput.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            highlightCommand(commandIndex + (e.key === 'ArrowDown' ? 1 : -1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            runCommand(commandIndex);
        }
    });

    dom.prefTheme.addEventListener('change', () => {
        setTheme(dom.prefTheme.value);
        syncColorInputs();
    });
    dom.prefFontSize.addEventListener('change', () => prefs.update({ fontSize: dom.prefFontSize.value }));
    dom.prefBgColor.addEventListener('input', () => {
        prefs.update({ customBg: dom.prefBgColor.value });
        syncColorInputs();
    });
    dom.prefTextColor.addEventListener('input', () => {
        prefs.update({ customText: dom.prefTextColor.value });
        syncColorInputs();
    });
    dom.resetColorsBtn.addEventListener('click', () => {
        prefs.update({ customBg: '', customText: '' });
        syncColorInputs();
    });
    dom.colorPresetGrid.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-preset-bg]');
        if (!chip) return;
        prefs.update({
            customBg: chip.dataset.presetBg || '',
            customText: chip.dataset.presetText || '',
        });
        syncColorInputs();
    });
    dom.prefMono.addEventListener('change', () => prefs.update({ mono: dom.prefMono.checked }));
    dom.prefZen.addEventListener('change', () => prefs.update({ zen: dom.prefZen.checked }));

    dom.saveTemplateForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const currentPlain = getEditorPlainText();
        if (!currentPlain.trim()) return;
        if (!templatesStore.addTemplate(dom.newTemplateNameInput.value, currentPlain)) {
            dom.saveStatus.textContent = 'Template could not be saved';
            return;
        }
        scheduleAutoSync(400);
        dom.newTemplateNameInput.value = '';
        renderTemplatesList();
    });

    dom.templatesList.addEventListener('click', (e) => {
        const del = e.target.closest('[data-delete-template]');
        if (del) {
            templatesStore.deleteTemplate(del.dataset.deleteTemplate);
            scheduleAutoSync(400);
            renderTemplatesList();
            return;
        }
        const ins = e.target.closest('[data-insert-template]');
        if (!ins) return;
        const tpl = templatesStore.getTemplates().find((t) => t.id === ins.dataset.insertTemplate);
        if (!tpl) return;
        closeToolDialog();
        insertTextAtCursor(tpl.content);
        updateStats();
        scheduleSave();
    });

    dom.generateShareBtn.addEventListener('click', async () => {
        const active = store.getActiveNote();
        if (!active) return;
        dom.generateShareBtn.disabled = true;
        try {
            const res = await neonSync.shareNote({
                noteId: active.id,
                title: active.title,
                content: getEditorStoredContent(),
            });
            dom.shareUrlInput.value = `${window.location.origin}${res.shareUrl}`;
            dom.shareLinkBox.hidden = false;
            dom.shareStatusBanner.hidden = false;
            dom.shareStatusBanner.dataset.state = 'synced';
            dom.shareStatusBanner.textContent = 'Read-only share link ready.';
        } catch (err) {
            dom.shareStatusBanner.hidden = false;
            dom.shareStatusBanner.dataset.state = 'error';
            dom.shareStatusBanner.textContent = err instanceof Error ? err.message : 'Share failed.';
        } finally {
            dom.generateShareBtn.disabled = false;
        }
    });

    dom.copyShareUrlBtn.addEventListener('click', async () => {
        if (!dom.shareUrlInput.value) return;
        try {
            await navigator.clipboard.writeText(dom.shareUrlInput.value);
        } catch {
            dom.shareUrlInput.select(); // so that Ctrl+C works
            return;
        }
        dom.copyShareUrlBtn.textContent = 'Copied!';
        setTimeout(() => {
            dom.copyShareUrlBtn.textContent = 'Copy';
        }, 1200);
    });

    dom.revokeShareBtn.addEventListener('click', async () => {
        const active = store.getActiveNote();
        if (!active) return;
        try {
            await neonSync.unshareNote(active.id);
            dom.shareLinkBox.hidden = true;
            dom.shareStatusBanner.hidden = false;
            dom.shareStatusBanner.dataset.state = 'signed-out';
            dom.shareStatusBanner.textContent = 'Share link revoked.';
        } catch (err) {
            dom.shareStatusBanner.hidden = false;
            dom.shareStatusBanner.dataset.state = 'error';
            dom.shareStatusBanner.textContent = err instanceof Error ? err.message : 'Revoke failed.';
        }
    });

    dom.aiDialog.addEventListener('click', async (e) => {
        const modeBtn = e.target.closest('[data-ai-mode]');
        if (!modeBtn) return;
        const mode = modeBtn.dataset.aiMode;
        const plain = getEditorPlainText();
        if (!plain.trim()) {
            dom.aiStatusText.textContent = 'Write some text in the note first.';
            return;
        }
        dom.aiStatusText.textContent = 'Processing...';
        dom.aiApplyBtn.hidden = true;
        dom.aiInsertBtn.hidden = true;
        dom.aiAddTasksBtn.hidden = true;
        try {
            const out = await neonSync.assistNote({ mode, text: plain });
            dom.aiResultOutput.value = out.result || '';
            lastAiTasks = Array.isArray(out.todos) ? out.todos : [];
            dom.aiStatusText.textContent =
                out.engine === 'neon-ai-gateway'
                    ? 'Generated via Neon AI Gateway'
                    : 'Picked out by simple built-in rules, not AI';
            dom.aiApplyBtn.hidden = mode === 'extract-tasks' || !out.result;
            dom.aiInsertBtn.hidden = !out.result;
            dom.aiAddTasksBtn.hidden = lastAiTasks.length === 0;
        } catch (err) {
            dom.aiStatusText.textContent = err instanceof Error ? err.message : 'Assistant error.';
        }
    });

    dom.aiApplyBtn.addEventListener('click', () => {
        if (!dom.aiResultOutput.value) return;
        closeToolDialog();
        setEditorStoredContent(dom.aiResultOutput.value);
        updateStats();
        scheduleSave();
    });

    dom.aiInsertBtn.addEventListener('click', () => {
        if (!dom.aiResultOutput.value) return;
        const sep = getEditorPlainText().trim() ? '\n\n' : '';
        closeToolDialog();
        if (formatMode === 'whatsapp') {
            dom.waEditor.setSelectionRange(dom.waEditor.value.length, dom.waEditor.value.length);
        } else {
            savedEditorRange = document.createRange();
            savedEditorRange.selectNodeContents(dom.editor);
            savedEditorRange.collapse(false);
        }
        insertTextAtCursor(sep + dom.aiResultOutput.value);
        updateStats();
        scheduleSave();
    });

    dom.aiAddTasksBtn.addEventListener('click', () => {
        for (const text of lastAiTasks) {
            todosStore.addTodo({ text });
        }
        renderTodosList();
        scheduleAutoSync(400);
        closeToolDialog();
        setTasksDrawerOpen(true);
    });

    // Voice dictation
    createVoiceDictation({
        button: dom.voiceBtn,
        onTranscript: (text) => {
            const before = getEditorTextBeforeCursor();
            const prefix = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
            insertTextAtCursor(prefix + text);
            updateStats();
            scheduleSave();
        },
        onStatus: (msg) => {
            dom.saveStatus.textContent = msg;
        },
    });

    // Tasks Drawer & Reminders
    dom.tasksBtn.addEventListener('click', () => setTasksDrawerOpen(dom.tasksDrawer.hidden));
    dom.closeTasksBtn.addEventListener('click', () => setTasksDrawerOpen(false));
    dom.enableAlertsBtn.addEventListener('click', async () => {
        if (typeof Notification === 'undefined') return;
        try {
            await Notification.requestPermission();
        } finally {
            updateNotificationButton();
        }
    });

    dom.todoForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const dueRaw = dom.todoDueInput.value;
        const dueAt = dueRaw ? new Date(dueRaw).getTime() : null;
        const created = todosStore.addTodo({
            text: dom.todoTextInput.value,
            dueAt: Number.isFinite(dueAt) ? dueAt : null,
        });
        if (!created) return;
        dom.todoTextInput.value = '';
        dom.todoDueInput.value = '';
        renderTodosList();
        checkDueReminders();
        scheduleAutoSync(400);
        dom.todoTextInput.focus();
    });

    dom.todosList.addEventListener('change', (e) => {
        const toggle = e.target.closest('[data-todo-toggle]');
        if (!toggle) return;
        todosStore.toggleTodo(toggle.dataset.todoToggle);
        renderTodosList();
        scheduleAutoSync(400);
    });

    dom.todosList.addEventListener('click', (e) => {
        const cancelBtn = e.target.closest('[data-todo-edit-cancel]');
        if (cancelBtn) {
            editingTodoId = null;
            renderTodosList();
            return;
        }
        const editBtn = e.target.closest('[data-todo-edit]');
        if (editBtn) {
            editingTodoId = editBtn.dataset.todoEdit;
            renderTodosList();
            return;
        }
        const del = e.target.closest('[data-todo-delete]');
        if (!del) return;
        if (editingTodoId === del.dataset.todoDelete) editingTodoId = null;
        const id = del.dataset.todoDelete;
        todosStore.deleteTodo(id);
        renderTodosList();
        scheduleAutoSync(400);
        showUndo('Task deleted', () => undoTodos([id]));
    });

    dom.todosList.addEventListener('dblclick', (e) => {
        const textEl = e.target.closest('[data-todo-text-id]');
        if (!textEl) return;
        editingTodoId = textEl.dataset.todoTextId;
        renderTodosList();
    });

    dom.todosList.addEventListener('submit', (e) => {
        const form = e.target.closest('[data-todo-edit-form]');
        if (!form) return;
        e.preventDefault();
        const id = form.dataset.todoEditForm;
        const textInput = form.querySelector('.todo-edit-text');
        const dueInput = form.querySelector('.todo-due-input');
        const dueRaw = dueInput ? dueInput.value : '';
        const dueAt = dueRaw ? new Date(dueRaw).getTime() : null;
        const updated = todosStore.updateTodo(id, {
            text: textInput ? textInput.value : '',
            dueAt: Number.isFinite(dueAt) ? dueAt : null,
        });
        if (!updated) return;
        editingTodoId = null;
        renderTodosList();
        checkDueReminders();
        scheduleAutoSync(400);
    });

    dom.todosList.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && editingTodoId) {
            e.stopPropagation();
            editingTodoId = null;
            renderTodosList();
        }
    });

    dom.clearDoneTodosBtn.addEventListener('click', () => {
        const ids = todosStore.getTodos('done').map((t) => t.id);
        if (todosStore.clearCompleted()) {
            renderTodosList();
            scheduleAutoSync(400);
            showUndo(ids.length === 1 ? 'Task cleared' : `${ids.length} tasks cleared`, () => undoTodos(ids));
        }
    });

    for (const btn of document.querySelectorAll('[data-todo-filter]')) {
        btn.addEventListener('click', () => {
            todoFilter = btn.dataset.todoFilter;
            for (const other of document.querySelectorAll('[data-todo-filter]')) {
                other.classList.toggle('active', other === btn);
            }
            renderTodosList();
        });
    }

    dom.reminderDoneBtn.addEventListener('click', () => {
        if (activeReminderId) {
            todosStore.toggleTodo(activeReminderId);
            renderTodosList();
            scheduleAutoSync(400);
        }
    });
    dom.reminderSnoozeBtn.addEventListener('click', () => {
        if (activeReminderId) {
            todosStore.snoozeTodo(activeReminderId, 10);
            renderTodosList();
            scheduleAutoSync(400);
        }
    });
    dom.reminderDismissBtn.addEventListener('click', () => {
        activeReminderId = null;
        showNextReminder();
    });

    // Account & Sync
    dom.accountBtn.addEventListener('click', openAccountDialog);
    dom.closeAccountBtn.addEventListener('click', closeAccountDialog);
    dom.accountBackdrop.addEventListener('click', closeAccountDialog);

    dom.googleLoginBtn.addEventListener('click', () => runAuthAction(() => neonSync.signInWithProvider('google')));
    dom.githubLoginBtn.addEventListener('click', () => runAuthAction(() => neonSync.signInWithProvider('github')));

    dom.emailAuthForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runAuthAction(() => neonSync.signInWithEmail(dom.authEmailInput.value, dom.authPasswordInput.value));
    });

    dom.emailSignUpBtn.addEventListener('click', () => {
        if (!dom.emailAuthForm.reportValidity()) return;
        runAuthAction(() => neonSync.signUpWithEmail(dom.authEmailInput.value, dom.authPasswordInput.value));
    });

    dom.autoSyncCheckbox.addEventListener('change', () => {
        neonSync.updateSettings({ autoSync: dom.autoSyncCheckbox.checked });
    });

    dom.syncNowBtn.addEventListener('click', () => {
        flushPendingSave();
        runAuthAction(() => neonSync.syncNow());
    });

    dom.signOutBtn.addEventListener('click', () => {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
        runAuthAction(() => neonSync.signOut());
    });

    dom.deleteAccountBtn.addEventListener('click', () => {
        const confirmText = window.prompt('Type DELETE to permanently delete your account and all cloud notes:');
        if (confirmText !== 'DELETE') return;
        clearTimeout(saveTimer);
        saveTimer = null;
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
        runAuthAction(() => neonSync.deleteAccount());
    });

    dom.editProfileBtn.addEventListener('click', () => {
        const user = neonSync.getUser();
        if (!user) return;
        dom.profileNameInput.value = user.name || '';
        dom.profileImageInput.value = user.image || '';
        renderAvatarInto(dom.profileAvatarPreview, user.name || user.email, user.image);
        updatePresetAvatarSelection(user.image || '');
        dom.currentPasswordInput.value = '';
        dom.newPasswordInput.value = '';
        dom.authSignedInView.hidden = true;
        dom.authEditProfileView.hidden = false;
        dom.profileNameInput.focus();
    });

    dom.presetAvatarsGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.preset-avatar-btn');
        if (!btn || !btn.dataset.avatar) return;
        const avatarPath = btn.dataset.avatar;
        runAuthAction(async () => {
            const user = neonSync.getUser();
            if (!user) return;
            await neonSync.updateProfile({
                name: dom.profileNameInput.value || user.name || user.email || 'User',
                image: avatarPath,
            });
            dom.profileImageInput.value = avatarPath;
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Avatar updated.';
        });
    });

    dom.uploadAvatarBtn.addEventListener('click', () => dom.profileImageFileInput.click());

    dom.profileImageFileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        await runAuthAction(async () => {
            const payload = await prepareAvatarPayload(file);
            const avatarUrl = await neonSync.uploadAvatar(payload);
            dom.profileImageInput.value = avatarUrl;
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Profile image uploaded.';
        });
    });

    dom.removeAvatarBtn.addEventListener('click', () => {
        runAuthAction(async () => {
            const user = neonSync.getUser();
            if (!user) return;
            await neonSync.removeAvatar();
            dom.profileImageInput.value = '';
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Profile image removed.';
        });
    });

    dom.backFromProfileBtn.addEventListener('click', () => {
        dom.authEditProfileView.hidden = true;
        dom.authSignedInView.hidden = false;
    });

    dom.editProfileForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runAuthAction(async () => {
            await neonSync.updateProfile({
                name: dom.profileNameInput.value,
                image: dom.profileImageInput.value,
            });
            dom.authEditProfileView.hidden = true;
            dom.authSignedInView.hidden = false;
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Profile updated.';
        });
    });

    dom.changePasswordForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runAuthAction(async () => {
            await neonSync.changePassword({
                currentPassword: dom.currentPasswordInput.value,
                newPassword: dom.newPasswordInput.value,
            });
            dom.currentPasswordInput.value = '';
            dom.newPasswordInput.value = '';
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Password updated.';
        });
    });

    dom.forgotPasswordBtn.addEventListener('click', () => {
        dom.resetEmailInput.value = dom.authEmailInput.value.trim();
        dom.authSignedOutView.hidden = true;
        dom.authResetView.hidden = false;
        dom.accountStatusBanner.dataset.state = 'signed-out';
        dom.accountStatusBanner.textContent = 'Request a reset code to update your password.';
        dom.resetEmailInput.focus();
    });

    dom.backToSignInBtn.addEventListener('click', () => {
        dom.authResetView.hidden = true;
        dom.authSignedOutView.hidden = false;
        dom.accountStatusBanner.dataset.state = 'signed-out';
        dom.accountStatusBanner.textContent = 'Not signed in. Notes are saved locally on this device.';
        dom.authEmailInput.focus();
    });

    dom.resetRequestForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runAuthAction(async () => {
            await neonSync.sendPasswordResetCode(dom.resetEmailInput.value);
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent =
                'If that email exists, a 6-digit reset code has been sent. Enter it below.';
            dom.resetOtpInput.focus();
        });
    });

    dom.resetConfirmForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runAuthAction(async () => {
            await neonSync.resetPasswordWithOtp(
                dom.resetEmailInput.value,
                dom.resetOtpInput.value,
                dom.resetNewPasswordInput.value
            );
            dom.authEmailInput.value = dom.resetEmailInput.value.trim();
            dom.resetOtpInput.value = '';
            dom.resetNewPasswordInput.value = '';
            dom.authResetView.hidden = true;
            dom.authSignedOutView.hidden = false;
            dom.accountStatusBanner.dataset.state = 'synced';
            dom.accountStatusBanner.textContent = 'Password reset complete. Sign in with your new password.';
            dom.authPasswordInput.focus();
        });
    });

    dom.exportBackupBtn.addEventListener('click', exportBackup);
    dom.importBackupBtn.addEventListener('click', () => dom.importBackupInput.click());
    dom.importBackupInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        await importBackupFile(file);
        e.target.value = '';
    });

    document.addEventListener('click', (e) => {
        if (dom.formatPill && !dom.formatPill.contains(e.target)) {
            setPillCaseMenuOpen(false);
        }
        if (dom.moreMenu && !dom.moreMenu.contains(e.target) && !dom.moreMenuBtn.contains(e.target)) {
            setMoreMenuOpen(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();

        if (mod && !e.altKey && (key === 'z' || key === 'y') && document.activeElement === dom.editor) {
            if (formatCleaner[key === 'y' || e.shiftKey ? 'redo' : 'undo']()) {
                e.preventDefault();
                afterCleanerChange();
            }
        } else if (mod && key === 'k') {
            e.preventDefault();
            openCommandPalette();
        } else if (mod && key === 'f') {
            e.preventDefault();
            search.open(false);
        } else if (mod && key === 'h') {
            e.preventDefault();
            search.open(true);
        } else if (mod && key === 's') {
            e.preventDefault();
            saveFile();
        } else if (mod && key === 'i' && (document.activeElement === dom.editor || document.activeElement === dom.waEditor)) {
            e.preventDefault();
            applyFormat('italic');
        } else if (mod && key === 'u' && document.activeElement === dom.editor) {
            e.preventDefault();
            applyFormat('underline');
        } else if (mod && key === 'b' && (document.activeElement === dom.editor || document.activeElement === dom.waEditor)) {
            e.preventDefault();
            applyFormat('bold');
        } else if (mod && key === 'b') {
            e.preventDefault();
            const isOpen = dom.sidebarToggleBtn.getAttribute('aria-expanded') === 'true';
            setSidebarOpen(!isOpen);
        } else if (e.key === 'Escape') {
            if (activeToolDialog) {
                closeToolDialog();
            } else if (!dom.accountDialog.hidden) {
                closeAccountDialog();
            } else if (dom.moreMenuBtn.getAttribute('aria-expanded') === 'true') {
                setMoreMenuOpen(false);
            } else if (search.isOpen()) {
                search.close();
            } else if (dom.pillCaseBtn && dom.pillCaseBtn.getAttribute('aria-expanded') === 'true') {
                setPillCaseMenuOpen(false);
            } else if (dom.formatPill && !dom.formatPill.hidden) {
                hideFormatPill();
            } else if (!dom.sidebarBackdrop.hidden) {
                setSidebarOpen(false, false);
            } else if (prefs.get().zen) {
                prefs.update({ zen: false });
            }
        }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        dom.installBtn.hidden = false;
    });

    dom.installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        dom.installBtn.hidden = true;
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        dom.installBtn.hidden = true;
        dom.saveStatus.textContent = 'App installed';
    });

    window.addEventListener('online', () => scheduleAutoSync(300));
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            readOtherTabs();
            scheduleAutoSync(300);
        } else {
            flushPendingSave();
        }
    });

    window.addEventListener('resize', () => {
        const isOpen = dom.sidebarToggleBtn.getAttribute('aria-expanded') === 'true';
        dom.sidebarBackdrop.hidden = !(isOpen && isCompactViewport());
        search.clampToViewport();
        if (search.isOpen()) search.renderHighlights();
    });

    window.addEventListener('beforeunload', (e) => {
        flushPendingSave();
        if (storageFailed) e.preventDefault();
    });

    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEYS.NEON_USER_ID) {
            neonSync.restoreSession();
        } else if ([store, todosStore, tagsStore, templatesStore].some((s) => s.storageKey === e.key)) {
            readOtherTabs();
        }
    });
}

/** Show what was changed in another tab of this browser. */
function readOtherTabs() {
    flushPendingSave();
    const tagsChanged = tagsStore.refresh();
    const templatesChanged = templatesStore.refresh();
    if (tagsChanged || templatesChanged) refreshLibraryUI();
    if (store.refresh()) refreshAfterExternalChange('Updated from another tab');
    if (todosStore.refresh()) renderTodosList();
}

function init() {
    applyTheme(resolveInitialTheme());
    applyFormatModeUI();
    dom.widthBtn.setAttribute('aria-pressed', String(prefs.get().narrow));
    initTooltips('.header [title], .doc-toolbar [title], .format-pill [title], .sidebar button[title], .search-dialog [title], .status-bar [title]');
    const savedSidebar = storageGet(STORAGE_KEYS.SIDEBAR);
    const openByDefault = savedSidebar ? savedSidebar === 'open' : !isCompactViewport();
    setSidebarOpen(openByDefault, false);

    renderTagSelectors();
    loadActiveNoteIntoEditor();
    renderTodosList();
    bindEvents();
    registerServiceWorker();
    checkDueReminders();
    setInterval(checkDueReminders, 15000);
    neonSync.restoreSession();
}

init();
