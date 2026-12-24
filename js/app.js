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
import { createSearchController } from './search-dialog.js';
import { createNeonSyncManager } from './neon-sync.js';
import { applyWhatsAppFormat, handleListEnter, renderWhatsAppPreview } from './whatsapp-format.js';
import { createPrefsManager, createVoiceDictation, EDITOR_COLOR_PRESETS } from './tools-ui.js';

const dom = {
    workspace: document.getElementById('workspace'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    notesTabBtn: document.getElementById('notesTabBtn'),
    trashTabBtn: document.getElementById('trashTabBtn'),
    trashBadge: document.getElementById('trashBadge'),
    newNoteBtn: document.getElementById('newNoteBtn'),
    emptyTrashBtn: document.getElementById('emptyTrashBtn'),
    sidebarFilters: document.getElementById('sidebarFilters'),
    noteFilterInput: document.getElementById('noteFilterInput'),
    tagFilterSelect: document.getElementById('tagFilterSelect'),
    manageTagsBtn: document.getElementById('manageTagsBtn'),
    notesList: document.getElementById('notesList'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    noteTagSelect: document.getElementById('noteTagSelect'),
    editorStage: document.getElementById('editorStage'),
    editor: document.getElementById('editor'),
    backdrop: document.getElementById('editorBackdrop'),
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
    pillAddTaskBtn: document.getElementById('pillAddTaskBtn'),
    wordCount: document.getElementById('wordCount'),
    charCount: document.getElementById('charCount'),
    lineCount: document.getElementById('lineCount'),
    cursorPos: document.getElementById('cursorPos'),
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
    templatesDialog: document.getElementById('templatesDialog'),
    saveTemplateForm: document.getElementById('saveTemplateForm'),
    newTemplateNameInput: document.getElementById('newTemplateNameInput'),
    templatesList: document.getElementById('templatesList'),
    tagsDialog: document.getElementById('tagsDialog'),
    createTagForm: document.getElementById('createTagForm'),
    newTagNameInput: document.getElementById('newTagNameInput'),
    newTagColorInput: document.getElementById('newTagColorInput'),
    tagsManageList: document.getElementById('tagsManageList'),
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

let saveTimer = null;
let autoSyncTimer = null;
let deferredInstallPrompt = null;
let isPreviewMode = false;
let sidebarTab = 'notes';
let todoFilter = 'all';
let activeReminderId = null;
let editingTodoId = null;
let activeToolDialog = null;
let lastAiTasks = [];
let emptyTrashArmed = false;
let emptyTrashTimer = null;

function isCompactViewport() {
    return window.innerWidth <= 820;
}

function applyTheme(theme) {
    const normalized = theme === 'dark' || theme === 'cmd' ? theme : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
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
        const metaColors = { light: '#0066cc', dark: '#1c1c1f', cmd: '#080d08' };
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
    dom.sidebarToggleBtn.setAttribute('aria-expanded', String(open));
    dom.sidebarBackdrop.hidden = !(open && isCompactViewport());
    if (persist) {
        storageSet(STORAGE_KEYS.SIDEBAR, open ? 'open' : 'closed');
    }
}

function updateCursorPosition() {
    const { line, column } = getCursorPosition(dom.editor.value, dom.editor.selectionStart);
    dom.cursorPos.textContent = `Ln ${line}, Col ${column}`;
}

function updateStats() {
    const { words, characters, lines } = computeStats(dom.editor.value);
    dom.wordCount.textContent = `Words: ${words}`;
    dom.charCount.textContent = `Characters: ${characters}`;
    dom.lineCount.textContent = `Lines: ${lines}`;
    updateCursorPosition();
}

function createActionIcon(pathD) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of pathD) {
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', d);
        svg.appendChild(path);
    }
    return svg;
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
    updateTrashBadge();
    renderNotesList();
}

function renderNotesList() {
    updateTrashBadge();
    const fragment = document.createDocumentFragment();

    if (sidebarTab === 'trash') {
        const trashed = store.getTrashedNotes();
        if (trashed.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'notes-empty';
            empty.textContent = 'Trash is empty';
            fragment.appendChild(empty);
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
            restoreBtn.appendChild(createActionIcon(['M3 7v6h6', 'M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13']));

            const purgeBtn = document.createElement('button');
            purgeBtn.type = 'button';
            purgeBtn.className = 'note-action-btn delete';
            purgeBtn.dataset.action = 'purge';
            purgeBtn.dataset.noteId = note.id;
            purgeBtn.title = 'Delete forever';
            purgeBtn.setAttribute('aria-label', `Permanently delete ${note.title}`);
            purgeBtn.appendChild(createActionIcon(['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6']));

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
        const empty = document.createElement('li');
        empty.className = 'notes-empty';
        empty.textContent = 'No matching notes';
        fragment.appendChild(empty);
        dom.notesList.replaceChildren(fragment);
        return;
    }

    for (const note of filtered) {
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
            pinBadge.textContent = '★';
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
            tagPill.textContent = tagsStore.getTagLabel(note.tag);
            const tagColor = tagsStore.getTagColor(note.tag);
            if (tagColor) {
                tagPill.style.color = tagColor;
                tagPill.style.backgroundColor = `color-mix(in srgb, ${tagColor} 16%, transparent)`;
            }
            metaRow.appendChild(tagPill);
        }

        const previewSpan = document.createElement('span');
        previewSpan.className = 'note-item-preview';
        previewSpan.textContent = getNotePreview(note.content);

        selectBtn.appendChild(metaRow);
        selectBtn.appendChild(previewSpan);

        const actions = document.createElement('div');
        actions.className = 'note-item-actions';

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'note-action-btn';
        pinBtn.dataset.action = 'pin';
        pinBtn.dataset.noteId = note.id;
        pinBtn.title = note.pinned ? 'Unpin note' : 'Pin note';
        pinBtn.setAttribute('aria-label', `${note.pinned ? 'Unpin' : 'Pin'} ${note.title}`);
        pinBtn.appendChild(
            createActionIcon(['M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z'])
        );

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'note-action-btn rename';
        renameBtn.dataset.action = 'rename';
        renameBtn.dataset.noteId = note.id;
        renameBtn.setAttribute('aria-label', `Rename ${note.title}`);
        renameBtn.title = 'Rename note';
        renameBtn.appendChild(
            createActionIcon(['M12 20h9', 'M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z'])
        );

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'note-action-btn delete';
        deleteBtn.dataset.action = 'delete';
        deleteBtn.dataset.noteId = note.id;
        deleteBtn.setAttribute('aria-label', `Move ${note.title} to Trash`);
        deleteBtn.title = 'Move to Trash';
        deleteBtn.appendChild(
            createActionIcon(['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M9 6V4h6v2'])
        );

        actions.appendChild(pinBtn);
        actions.appendChild(renameBtn);
        actions.appendChild(deleteBtn);

        li.appendChild(selectBtn);
        li.appendChild(actions);
        fragment.appendChild(li);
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
    dom.editor.value = active.content;
    dom.editor.scrollTop = 0;
    hideFormatPill();
    updateStats();
    renderNotesList();
    if (isPreviewMode) {
        refreshPreview();
    }
    if (search.isOpen()) {
        search.refresh();
    }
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
    if (!dom.formatPill || !dom.caretMirror || isPreviewMode) {
        hideFormatPill();
        return;
    }
    const start = dom.editor.selectionStart;
    const end = dom.editor.selectionEnd;
    if (start === end || document.activeElement !== dom.editor) {
        hideFormatPill();
        return;
    }

    const text = dom.editor.value;
    const marker = document.createElement('span');
    marker.textContent = text.slice(start, end) || '\u200b';
    dom.caretMirror.replaceChildren(
        document.createTextNode(text.slice(0, start)),
        marker,
        document.createTextNode(text.slice(end))
    );
    dom.caretMirror.scrollTop = dom.editor.scrollTop;

    const stageRect = dom.editorStage.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();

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

function applyFormat(format) {
    const start = dom.editor.selectionStart;
    const end = dom.editor.selectionEnd;
    const scrollTop = dom.editor.scrollTop;
    const result = applyWhatsAppFormat(dom.editor.value, start, end, format);

    dom.editor.value = result.text;
    dom.editor.focus();
    dom.editor.setSelectionRange(result.selectionStart, result.selectionEnd);
    dom.editor.scrollTop = scrollTop;

    updateStats();
    scheduleSave();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
    updateFormatPillPosition();
}

function refreshPreview() {
    renderWhatsAppPreview(dom.waMessageBody, dom.editor.value);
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
    if (isPreviewMode) {
        hideFormatPill();
        refreshPreview();
    } else {
        dom.editor.focus();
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
    } else if (state === 'error') {
        dom.syncStatusText.textContent = 'Sync error';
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
    onNotesUpdated: () => {
        for (const n of store.getNotes()) {
            if (n.tag) tagsStore.ensureTagExists(n.tag);
        }
        renderTagSelectors();
        loadActiveNoteIntoEditor();
        dom.saveStatus.textContent = 'Updated from cloud';
    },
    onTodosUpdated: () => {
        renderTodosList();
        checkDueReminders();
    },
    onStatusChange: updateAccountUI,
});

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

    const items = todosStore.getTodos(todoFilter);
    const fragment = document.createDocumentFragment();

    if (items.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'notes-empty';
        empty.textContent = todoFilter === 'done' ? 'No completed tasks' : 'No tasks yet';
        fragment.appendChild(empty);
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
        editBtn.appendChild(
            createActionIcon(['M12 20h9', 'M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z'])
        );

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'note-action-btn delete';
        delBtn.dataset.todoDelete = item.id;
        delBtn.setAttribute('aria-label', `Delete "${item.text}"`);
        delBtn.title = 'Delete task';
        delBtn.appendChild(
            createActionIcon(['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'])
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

function showReminderAlert(todo) {
    activeReminderId = todo.id;
    dom.reminderToastText.textContent = todo.text;
    dom.reminderToast.hidden = false;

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

    const first = dueList[0];
    todosStore.markNotified(first.id);
    showReminderAlert(first);
    renderTodosList();
    scheduleAutoSync(400);
}

function scheduleAutoSync(delayMs = 1500) {
    const cfg = neonSync.getConfig();
    if (!neonSync.getUser() || !cfg.autoSync) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
        neonSync.syncNow();
    }, delayMs);
}

function persistActiveContent() {
    const ok = store.updateActiveContent(dom.editor.value);
    dom.saveStatus.textContent = ok ? 'Saved locally' : 'Local storage unavailable';
    renderNotesList();
    scheduleAutoSync(1500);
}

function scheduleSave() {
    dom.saveStatus.textContent = 'Saving...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistActiveContent, 250);
}

function flushPendingSave() {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        persistActiveContent();
    }
}

const search = createSearchController({
    editor: dom.editor,
    backdrop: dom.backdrop,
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

function transformCase(mode) {
    const text = dom.editor.value;
    const start = dom.editor.selectionStart;
    const end = dom.editor.selectionEnd;
    const hasSelection = start !== end;
    const target = hasSelection ? text.slice(start, end) : text;
    const converted = convertTextCase(target, mode);

    const scrollTop = dom.editor.scrollTop;
    if (hasSelection) {
        dom.editor.setRangeText(converted, start, end, 'select');
    } else {
        dom.editor.value = converted;
    }
    dom.editor.scrollTop = scrollTop;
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

    downloadBlob(dom.editor.value, sanitizeFilename(inputName));
}

function clearText() {
    if (!dom.editor.value) {
        dom.editor.focus();
        return;
    }
    if (!window.confirm('Clear all text in this note?')) return;

    dom.editor.value = '';
    hideFormatPill();
    updateStats();
    persistActiveContent();
    if (isPreviewMode) refreshPreview();
    if (search.isOpen()) search.refresh();
    dom.editor.focus();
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
    dom.editor.focus();
}

async function importNoteFile(file) {
    if (!file) return;
    const text = await file.text();
    const baseTitle = file.name.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Imported Note';
    flushPendingSave();
    setSidebarTab('notes');
    store.createNote(baseTitle, text);
    loadActiveNoteIntoEditor();
    dom.saveStatus.textContent = `Imported "${file.name}"`;
    scheduleAutoSync(400);
}

function handleNoteListClick(e) {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
        const { action, noteId } = actionBtn.dataset;

        if (action === 'restore') {
            store.restoreNote(noteId);
            setSidebarTab('notes');
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Note restored';
            scheduleAutoSync(400);
            return;
        }

        if (action === 'purge') {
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
            store.deleteNote(noteId);
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Moved to Trash';
            scheduleAutoSync(400);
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
    dom.editor.focus();
}

// More menu & Tool Dialogs
function setMoreMenuOpen(open) {
    dom.moreMenuBtn.setAttribute('aria-expanded', String(open));
    dom.moreMenu.hidden = !open;
}

function closeToolDialog() {
    if (!activeToolDialog) return;
    activeToolDialog.hidden = true;
    activeToolDialog = null;
    dom.toolBackdrop.hidden = true;
    dom.editor.focus();
}

function openToolDialog(dialog) {
    closeAccountDialog();
    closeToolDialog();
    setMoreMenuOpen(false);
    activeToolDialog = dialog;
    dom.toolBackdrop.hidden = false;
    dialog.hidden = false;
}

function syncColorInputs() {
    const p = prefs.get();
    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const defaults = {
        light: { bg: '#ffffff', text: '#18181b' },
        dark: { bg: '#1c1c1f', text: '#f4f4f5' },
        cmd: { bg: '#080d08', text: '#39ff7a' },
    }[theme] || { bg: '#ffffff', text: '#18181b' };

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

function openSettingsDialog() {
    const p = prefs.get();
    dom.prefTheme.value = document.documentElement.getAttribute('data-theme') || 'light';
    dom.prefFontSize.value = p.fontSize;
    dom.prefMono.checked = p.mono;
    dom.prefZen.checked = p.zen;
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
            del.appendChild(createActionIcon(['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6']));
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
        pill.style.color = tag.color;
        pill.style.backgroundColor = `color-mix(in srgb, ${tag.color} 16%, transparent)`;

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
        { label: 'Toggle Preview (WhatsApp)', meta: 'View', run: () => setPreviewMode(!isPreviewMode) },
        { label: 'Toggle To-Do & Reminders', meta: 'Panel', run: () => setTasksDrawerOpen(dom.tasksDrawer.hidden) },
        { label: 'Theme: Command Line (CMD)', meta: 'Theme', run: () => setTheme('cmd') },
        { label: 'Theme: Dark Mode', meta: 'Theme', run: () => setTheme('dark') },
        { label: 'Theme: Light Mode', meta: 'Theme', run: () => setTheme('light') },
        { label: 'Reset Editor Colors', meta: 'Theme', run: () => prefs.update({ customBg: '', customText: '' }) },
        { label: 'Toggle Focus / Zen Mode', meta: 'View', run: () => prefs.update({ zen: !prefs.get().zen }) },
        { label: 'Editor Settings', meta: 'Preferences', run: openSettingsDialog },
        { label: 'WhatsApp Templates', meta: 'Insert', run: openTemplatesDialog },
        { label: 'Manage Tags (Create / Delete)', meta: 'Tags', run: openTagsDialog },
        { label: 'Share Note Link', meta: 'Share', run: openShareDialog },
        { label: 'AI Rewrite & Summary', meta: 'Assistant', run: openAiDialog },
        { label: 'Import .txt / .md File', meta: 'File', run: () => dom.importNoteInput.click() },
        { label: 'Search & Replace', meta: 'Ctrl+F', run: () => search.open(false) },
    ];

    const notes = store.getNotes().map((n) => ({
        label: n.title,
        meta: n.tag ? `Note • ${n.tag}` : 'Note',
        run: () => {
            setSidebarTab('notes');
            store.selectNote(n.id);
            loadActiveNoteIntoEditor();
        },
    }));

    const combined = [...actions, ...notes].filter((item) =>
        !q || item.label.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q)
    );

    const fragment = document.createDocumentFragment();
    for (const item of combined.slice(0, 14)) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'command-item';
        const span = document.createElement('span');
        span.textContent = item.label;
        const meta = document.createElement('span');
        meta.className = 'command-meta';
        meta.textContent = item.meta;
        btn.appendChild(span);
        btn.appendChild(meta);
        btn.addEventListener('click', () => {
            closeToolDialog();
            item.run();
        });
        li.appendChild(btn);
        fragment.appendChild(li);
    }
    dom.commandList.replaceChildren(fragment);
}

function openCommandPalette() {
    dom.commandInput.value = '';
    renderCommandPalette('');
    openToolDialog(dom.commandDialog);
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

    dom.accountBackdrop.hidden = false;
    dom.accountDialog.hidden = false;
}

function closeAccountDialog() {
    if (dom.accountDialog.hidden) return;
    dom.accountBackdrop.hidden = true;
    dom.accountDialog.hidden = true;
    dom.editor.focus();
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
            version: 2,
            exportedAt: new Date().toISOString(),
            notes: store.getAllNotesRaw(),
            todos: todosStore.getAllTodosRaw(),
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
        store.mergeRemoteNotes(list);
        if (parsed && Array.isArray(parsed.todos)) {
            todosStore.mergeRemoteTodos(parsed.todos);
            renderTodosList();
        }
        loadActiveNoteIntoEditor();
        dom.saveStatus.textContent = 'Backup imported';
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

    dom.editor.addEventListener('input', () => {
        updateStats();
        scheduleSave();
        updateFormatPillPosition();
        if (search.isOpen()) search.refresh();
    });

    dom.editor.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (dom.editor.selectionStart === dom.editor.selectionEnd) {
                const listUpdate = handleListEnter(dom.editor.value, dom.editor.selectionStart);
                if (listUpdate) {
                    e.preventDefault();
                    const scrollTop = dom.editor.scrollTop;
                    dom.editor.value = listUpdate.text;
                    dom.editor.setSelectionRange(listUpdate.cursor, listUpdate.cursor);
                    dom.editor.scrollTop = scrollTop;
                    updateStats();
                    scheduleSave();
                }
            }
        }
    });

    dom.editor.addEventListener('scroll', () => {
        search.syncScroll();
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('click', () => {
        updateCursorPosition();
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('mouseup', () => requestAnimationFrame(updateFormatPillPosition));
    dom.editor.addEventListener('keyup', () => {
        updateCursorPosition();
        updateFormatPillPosition();
    });
    dom.editor.addEventListener('select', updateFormatPillPosition);
    dom.editor.addEventListener('blur', (e) => {
        if (e.relatedTarget && dom.formatPill.contains(e.relatedTarget)) return;
        hideFormatPill();
    });

    document.addEventListener('selectionchange', () => {
        if (document.activeElement === dom.editor) {
            updateFormatPillPosition();
        }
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
            const selected = dom.editor.value.slice(dom.editor.selectionStart, dom.editor.selectionEnd).trim();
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

    dom.copyWhatsAppBtn.addEventListener('click', async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(dom.editor.value);
            } else {
                dom.editor.select();
                document.execCommand('copy');
            }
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
            scheduleAutoSync(400);
        }
        dom.saveStatus.textContent = `Tag "${created.name}" created`;
    });

    dom.tagsManageList.addEventListener('click', (e) => {
        const del = e.target.closest('[data-delete-tag]');
        if (!del) return;
        const tagId = del.dataset.deleteTag;
        if (!tagsStore.deleteTag(tagId)) return;
        const updatedNotes = store.clearTag(tagId);
        if (dom.tagFilterSelect.value === tagId) {
            dom.tagFilterSelect.value = '';
        }
        renderTagSelectors();
        loadActiveNoteIntoEditor();
        renderTagsManageList();
        if (updatedNotes > 0) {
            scheduleAutoSync(400);
        }
        dom.saveStatus.textContent = 'Tag deleted';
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
        if (!dom.editor.value.trim()) return;
        templatesStore.addTemplate(dom.newTemplateNameInput.value, dom.editor.value);
        dom.newTemplateNameInput.value = '';
        renderTemplatesList();
    });

    dom.templatesList.addEventListener('click', (e) => {
        const del = e.target.closest('[data-delete-template]');
        if (del) {
            templatesStore.deleteTemplate(del.dataset.deleteTemplate);
            renderTemplatesList();
            return;
        }
        const ins = e.target.closest('[data-insert-template]');
        if (!ins) return;
        const tpl = templatesStore.getTemplates().find((t) => t.id === ins.dataset.insertTemplate);
        if (!tpl) return;
        const pos = dom.editor.selectionStart;
        const prefix = dom.editor.value && !dom.editor.value.endsWith('\n') && pos === dom.editor.value.length ? '\n' : '';
        dom.editor.setRangeText(prefix + tpl.content, pos, dom.editor.selectionEnd, 'end');
        updateStats();
        scheduleSave();
        closeToolDialog();
    });

    dom.generateShareBtn.addEventListener('click', async () => {
        const active = store.getActiveNote();
        if (!active) return;
        dom.generateShareBtn.disabled = true;
        try {
            const res = await neonSync.shareNote({
                noteId: active.id,
                title: active.title,
                content: dom.editor.value,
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
        await navigator.clipboard?.writeText(dom.shareUrlInput.value);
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
        if (!dom.editor.value.trim()) {
            dom.aiStatusText.textContent = 'Write some text in the note first.';
            return;
        }
        dom.aiStatusText.textContent = 'Processing...';
        dom.aiApplyBtn.hidden = true;
        dom.aiInsertBtn.hidden = true;
        dom.aiAddTasksBtn.hidden = true;
        try {
            const out = await neonSync.assistNote({ mode, text: dom.editor.value });
            dom.aiResultOutput.value = out.result || '';
            lastAiTasks = Array.isArray(out.todos) ? out.todos : [];
            dom.aiStatusText.textContent =
                out.engine === 'neon-ai-gateway'
                    ? 'Generated via Neon AI Gateway'
                    : 'Generated via built-in Smart Assistant';
            dom.aiApplyBtn.hidden = mode === 'extract-tasks' || !out.result;
            dom.aiInsertBtn.hidden = !out.result;
            dom.aiAddTasksBtn.hidden = lastAiTasks.length === 0;
        } catch (err) {
            dom.aiStatusText.textContent = err instanceof Error ? err.message : 'Assistant error.';
        }
    });

    dom.aiApplyBtn.addEventListener('click', () => {
        if (!dom.aiResultOutput.value) return;
        dom.editor.value = dom.aiResultOutput.value;
        updateStats();
        scheduleSave();
        closeToolDialog();
    });

    dom.aiInsertBtn.addEventListener('click', () => {
        if (!dom.aiResultOutput.value) return;
        const sep = dom.editor.value.trim() ? '\n\n' : '';
        dom.editor.value += sep + dom.aiResultOutput.value;
        updateStats();
        scheduleSave();
        closeToolDialog();
    });

    dom.aiAddTasksBtn.addEventListener('click', () => {
        for (const text of lastAiTasks) {
            todosStore.addTodo({ text });
        }
        renderTodosList();
        scheduleAutoSync(400);
        setTasksDrawerOpen(true);
        closeToolDialog();
    });

    // Voice dictation
    createVoiceDictation({
        button: dom.voiceBtn,
        onTranscript: (text) => {
            const pos = dom.editor.selectionStart;
            const prefix = pos > 0 && !/\s$/.test(dom.editor.value.slice(0, pos)) ? ' ' : '';
            dom.editor.setRangeText(prefix + text, pos, dom.editor.selectionEnd, 'end');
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
        todosStore.deleteTodo(del.dataset.todoDelete);
        if (activeReminderId === del.dataset.todoDelete) {
            dom.reminderToast.hidden = true;
            activeReminderId = null;
        }
        renderTodosList();
        scheduleAutoSync(400);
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
        if (todosStore.clearCompleted()) {
            renderTodosList();
            scheduleAutoSync(400);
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
        dom.reminderToast.hidden = true;
        activeReminderId = null;
    });
    dom.reminderSnoozeBtn.addEventListener('click', () => {
        if (activeReminderId) {
            todosStore.snoozeTodo(activeReminderId, 10);
            renderTodosList();
            scheduleAutoSync(400);
        }
        dom.reminderToast.hidden = true;
        activeReminderId = null;
    });
    dom.reminderDismissBtn.addEventListener('click', () => {
        dom.reminderToast.hidden = true;
        activeReminderId = null;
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
        clearTimeout(saveTimer);
        saveTimer = null;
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

        if (mod && key === 'k') {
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
        } else if (mod && key === 'i' && document.activeElement === dom.editor) {
            e.preventDefault();
            applyFormat('italic');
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

    window.addEventListener('beforeunload', flushPendingSave);
}

function init() {
    applyTheme(resolveInitialTheme());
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
