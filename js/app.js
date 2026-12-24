import { STORAGE_KEYS, resolveInitialTheme, storageGet, storageSet } from './storage.js';
import {
    computeStats,
    convertTextCase,
    getCursorPosition,
    getNotePreview,
    sanitizeFilename,
} from './text-utils.js';
import { createNotesStore } from './notes-store.js';
import { createSearchController } from './search-dialog.js';
import { createNeonSyncManager } from './neon-sync.js';

const dom = {
    workspace: document.getElementById('workspace'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    newNoteBtn: document.getElementById('newNoteBtn'),
    noteFilterInput: document.getElementById('noteFilterInput'),
    notesList: document.getElementById('notesList'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    editor: document.getElementById('editor'),
    backdrop: document.getElementById('editorBackdrop'),
    wordCount: document.getElementById('wordCount'),
    charCount: document.getElementById('charCount'),
    lineCount: document.getElementById('lineCount'),
    cursorPos: document.getElementById('cursorPos'),
    saveStatus: document.getElementById('saveStatus'),
    syncStatusText: document.getElementById('syncStatusText'),
    syncDot: document.getElementById('syncDot'),
    caseMenuBtn: document.getElementById('caseMenuBtn'),
    caseMenu: document.getElementById('caseMenu'),
    saveBtn: document.getElementById('saveBtn'),
    clearBtn: document.getElementById('clearBtn'),
    searchBtn: document.getElementById('searchBtn'),
    accountBtn: document.getElementById('accountBtn'),
    accountBtnLabel: document.getElementById('accountBtnLabel'),
    installBtn: document.getElementById('installBtn'),
    darkModeBtn: document.getElementById('darkModeBtn'),
    moonIcon: document.getElementById('moonIcon'),
    sunIcon: document.getElementById('sunIcon'),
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
};

const store = createNotesStore();
let saveTimer = null;
let autoSyncTimer = null;
let deferredInstallPrompt = null;

function isCompactViewport() {
    return window.innerWidth <= 820;
}

function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    dom.darkModeBtn.setAttribute('aria-pressed', String(isDark));
    dom.moonIcon.hidden = isDark;
    dom.sunIcon.hidden = !isDark;
    if (dom.themeColorMeta) {
        dom.themeColorMeta.setAttribute('content', isDark ? '#1c1c1f' : '#0066cc');
    }
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    storageSet(STORAGE_KEYS.THEME, next);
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

function renderNotesList() {
    const active = store.getActiveNote();
    const filtered = store.filterNotes(dom.noteFilterInput.value);
    const fragment = document.createDocumentFragment();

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

        const titleSpan = document.createElement('span');
        titleSpan.className = 'note-item-title';
        titleSpan.textContent = note.title;

        const previewSpan = document.createElement('span');
        previewSpan.className = 'note-item-preview';
        previewSpan.textContent = getNotePreview(note.content);

        selectBtn.appendChild(titleSpan);
        selectBtn.appendChild(previewSpan);

        const actions = document.createElement('div');
        actions.className = 'note-item-actions';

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
        deleteBtn.setAttribute('aria-label', `Delete ${note.title}`);
        deleteBtn.title = 'Delete note';
        deleteBtn.appendChild(
            createActionIcon(['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M9 6V4h6v2'])
        );

        actions.appendChild(renameBtn);
        actions.appendChild(deleteBtn);

        li.appendChild(selectBtn);
        li.appendChild(actions);
        fragment.appendChild(li);
    }

    dom.notesList.replaceChildren(fragment);
}

function loadActiveNoteIntoEditor() {
    const active = store.getActiveNote();
    if (!active) return;
    dom.noteTitleInput.value = active.title;
    dom.editor.value = active.content;
    dom.editor.scrollTop = 0;
    updateStats();
    renderNotesList();
    if (search.isOpen()) {
        search.refresh();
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
        dom.accountStatusBanner.textContent = timeStr
            ? `Synced to cloud at ${timeStr}.`
            : 'Synced to cloud.';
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
    onNotesUpdated: () => {
        loadActiveNoteIntoEditor();
        dom.saveStatus.textContent = 'Updated from cloud';
    },
    onStatusChange: updateAccountUI,
});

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

function setCaseMenuOpen(open) {
    dom.caseMenuBtn.setAttribute('aria-expanded', String(open));
    dom.caseMenu.hidden = !open;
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
    if (search.isOpen()) {
        search.refresh();
    }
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
    updateStats();
    persistActiveContent();
    if (search.isOpen()) {
        search.refresh();
    }
    dom.editor.focus();
}

function createNewNote() {
    flushPendingSave();
    store.createNote();
    dom.noteFilterInput.value = '';
    loadActiveNoteIntoEditor();
    dom.saveStatus.textContent = 'New note created';
    scheduleAutoSync(400);
    if (isCompactViewport()) {
        setSidebarOpen(false, false);
    }
    dom.editor.focus();
}

function handleNoteListClick(e) {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
        const { action, noteId } = actionBtn.dataset;
        const target = store.getNotes().find((n) => n.id === noteId);
        if (!target) return;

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
            if (target.content.trim() && !window.confirm(`Delete "${target.title}"?`)) {
                return;
            }
            flushPendingSave();
            store.deleteNote(noteId);
            loadActiveNoteIntoEditor();
            dom.saveStatus.textContent = 'Note deleted';
            scheduleAutoSync(400);
            return;
        }
    }

    const selectBtn = e.target.closest('[data-note-id]');
    if (!selectBtn) return;

    flushPendingSave();
    store.selectNote(selectBtn.dataset.noteId);
    loadActiveNoteIntoEditor();
    if (isCompactViewport()) {
        setSidebarOpen(false, false);
    }
    dom.editor.focus();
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

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
            || await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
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
            version: 1,
            exportedAt: new Date().toISOString(),
            notes: store.getAllNotesRaw(),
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
            .catch(() => {
                // Keep app functional even if service worker registration is blocked
            });
    });
}

function bindEvents() {
    dom.sidebarToggleBtn.addEventListener('click', () => {
        const isOpen = dom.sidebarToggleBtn.getAttribute('aria-expanded') === 'true';
        setSidebarOpen(!isOpen);
    });

    dom.sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false, false));
    dom.newNoteBtn.addEventListener('click', createNewNote);
    dom.noteFilterInput.addEventListener('input', renderNotesList);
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

    dom.editor.addEventListener('input', () => {
        updateStats();
        scheduleSave();
        if (search.isOpen()) {
            search.refresh();
        }
    });

    dom.editor.addEventListener('scroll', search.syncScroll);
    dom.editor.addEventListener('click', updateCursorPosition);
    dom.editor.addEventListener('keyup', updateCursorPosition);

    dom.darkModeBtn.addEventListener('click', toggleTheme);
    dom.saveBtn.addEventListener('click', saveFile);
    dom.clearBtn.addEventListener('click', clearText);

    dom.searchBtn.addEventListener('click', () => {
        if (search.isOpen()) search.close();
        else search.open(false);
    });

    dom.accountBtn.addEventListener('click', openAccountDialog);
    dom.closeAccountBtn.addEventListener('click', closeAccountDialog);
    dom.accountBackdrop.addEventListener('click', closeAccountDialog);

    dom.googleLoginBtn.addEventListener('click', () => {
        runAuthAction(() => neonSync.signInWithProvider('google'));
    });

    dom.githubLoginBtn.addEventListener('click', () => {
        runAuthAction(() => neonSync.signInWithProvider('github'));
    });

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
        const confirmText = window.prompt(
            'Type DELETE to permanently delete your account and all cloud notes:'
        );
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

    dom.caseMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dom.caseMenuBtn.getAttribute('aria-expanded') === 'true';
        setCaseMenuOpen(!isOpen);
    });

    dom.caseMenu.addEventListener('click', (e) => {
        const item = e.target.closest('[data-case]');
        if (!item) return;
        transformCase(item.dataset.case);
        setCaseMenuOpen(false);
    });

    document.addEventListener('click', (e) => {
        if (!dom.caseMenu.contains(e.target) && !dom.caseMenuBtn.contains(e.target)) {
            setCaseMenuOpen(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();

        if (mod && key === 'f') {
            e.preventDefault();
            search.open(false);
        } else if (mod && key === 'h') {
            e.preventDefault();
            search.open(true);
        } else if (mod && key === 's') {
            e.preventDefault();
            saveFile();
        } else if (mod && key === 'b') {
            e.preventDefault();
            const isOpen = dom.sidebarToggleBtn.getAttribute('aria-expanded') === 'true';
            setSidebarOpen(!isOpen);
        } else if (e.key === 'Escape') {
            if (!dom.accountDialog.hidden) {
                closeAccountDialog();
            } else if (dom.caseMenuBtn.getAttribute('aria-expanded') === 'true') {
                setCaseMenuOpen(false);
                dom.caseMenuBtn.focus();
            } else if (search.isOpen()) {
                search.close();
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

    window.addEventListener('online', () => {
        scheduleAutoSync(300);
    });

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
        if (search.isOpen()) {
            search.renderHighlights();
        }
    });

    window.addEventListener('beforeunload', flushPendingSave);
}

function init() {
    applyTheme(resolveInitialTheme());
    const savedSidebar = storageGet(STORAGE_KEYS.SIDEBAR);
    const openByDefault = savedSidebar ? savedSidebar === 'open' : !isCompactViewport();
    setSidebarOpen(openByDefault, false);

    loadActiveNoteIntoEditor();
    bindEvents();
    registerServiceWorker();
    neonSync.restoreSession();
}

init();
