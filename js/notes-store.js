import { STORAGE_KEYS, storageGet, storageGetJSON, storageSetJSON } from './storage.js';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `note-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeNote(title = 'Untitled Note', content = '', { isStarter = false, fromRemote = false } = {}) {
    const now = Date.now();
    return {
        id: generateId(),
        title: title.trim() || 'Untitled Note',
        content,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        isStarter,
        fromRemote,
    };
}

export function isValidNote(item) {
    return (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string'
    );
}

function normalizeNote(item) {
    const now = Date.now();
    return {
        id: item.id,
        title: item.title,
        content: item.content,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
        deletedAt: typeof item.deletedAt === 'number' ? item.deletedAt : null,
        isStarter: Boolean(item.isStarter),
        fromRemote: Boolean(item.fromRemote),
    };
}

function isBlankUntitled(note) {
    return Boolean(note && !note.deletedAt && note.title === 'Untitled Note' && note.content === '');
}

/**
 * Create a multi-note store backed by localStorage with sync merge support.
 */
export function createNotesStore() {
    let notes = [];
    let activeId = null;

    function activeNotes() {
        return notes.filter((note) => !note.deletedAt);
    }

    function ensureActiveNote() {
        const visible = activeNotes();
        if (visible.length === 0) {
            const fresh = makeNote('Untitled Note', '', { isStarter: true });
            notes.unshift(fresh);
            activeId = fresh.id;
            return;
        }
        if (!visible.some((note) => note.id === activeId)) {
            activeId = visible[0].id;
        }
    }

    function load() {
        const saved = storageGetJSON(STORAGE_KEYS.NOTES, null);
        if (saved && Array.isArray(saved.notes)) {
            notes = saved.notes.filter(isValidNote).map(normalizeNote);
            activeId = typeof saved.activeId === 'string' ? saved.activeId : null;
        }

        if (activeNotes().length === 0) {
            const legacyContent = storageGet(STORAGE_KEYS.LEGACY_CONTENT);
            const hasLegacy = typeof legacyContent === 'string' && legacyContent.length > 0;
            const initial = makeNote('Untitled Note', hasLegacy ? legacyContent : '', {
                isStarter: !hasLegacy,
            });
            notes.unshift(initial);
            activeId = initial.id;
            save();
            return;
        }

        ensureActiveNote();
        const visible = activeNotes();
        if (visible.length === 1 && isBlankUntitled(visible[0]) && !visible[0].fromRemote) {
            visible[0].isStarter = true;
        }
    }

    function save() {
        return storageSetJSON(STORAGE_KEYS.NOTES, { notes, activeId });
    }

    function getNotes() {
        return activeNotes();
    }

    function getAllNotesRaw() {
        return notes.map((note) => ({ ...note }));
    }

    function getSyncableNotes() {
        return notes
            .filter((note) => {
                if (note.isStarter) return false;
                if (isBlankUntitled(note) && !note.fromRemote) return false;
                return true;
            })
            .map((note) => ({ ...note }));
    }

    function getActiveNote() {
        const visible = activeNotes();
        return visible.find((note) => note.id === activeId) || visible[0];
    }

    function selectNote(id) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return null;
        activeId = target.id;
        save();
        return target;
    }

    function createNote(title = 'Untitled Note', content = '') {
        const visibleCount = activeNotes().length;
        const nextTitle = title.trim() || `Untitled Note ${visibleCount + 1}`;
        const note = makeNote(nextTitle, content);
        notes.unshift(note);
        activeId = note.id;
        save();
        return note;
    }

    function updateActiveContent(content) {
        const active = getActiveNote();
        if (!active) return false;
        active.content = content;
        active.updatedAt = Date.now();
        active.isStarter = false;
        return save();
    }

    function renameNote(id, newTitle) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return null;
        target.title = newTitle.trim() || 'Untitled Note';
        target.updatedAt = Date.now();
        target.isStarter = false;
        save();
        return target;
    }

    function deleteNote(id) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return getActiveNote();

        const now = Date.now();
        target.deletedAt = now;
        target.updatedAt = now;

        ensureActiveNote();
        save();
        return getActiveNote();
    }

    function filterNotes(query) {
        const q = query.trim().toLowerCase();
        const visible = activeNotes();
        if (!q) return visible;
        return visible.filter(
            (note) =>
                note.title.toLowerCase().includes(q) ||
                note.content.toLowerCase().includes(q)
        );
    }

    /**
     * Merge remote notes (including tombstones) into local store using latest updatedAt.
     * Avoids duplicating a fresh untouched default note when pulling existing remote notes.
     * @param {Array<object>} remoteList
     * @returns {{ changed: boolean, notes: Array<object> }}
     */
    function mergeRemoteNotes(remoteList) {
        if (!Array.isArray(remoteList)) {
            return { changed: false, notes: getAllNotesRaw() };
        }

        const validRemote = remoteList.filter(isValidNote).map((n) => ({
            ...normalizeNote(n),
            isStarter: false,
            fromRemote: true,
        }));
        const remoteVisible = validRemote.filter((n) => !n.deletedAt);
        const visibleLocal = activeNotes();
        const dropUntouchedStarter =
            remoteVisible.length > 0 &&
            visibleLocal.length === 1 &&
            (visibleLocal[0].isStarter ||
                (visibleLocal[0].content === '' && visibleLocal[0].title === 'Untitled Note'));

        const byId = new Map();
        for (const localNote of notes) {
            if (dropUntouchedStarter && localNote.id === visibleLocal[0].id) {
                continue;
            }
            byId.set(localNote.id, localNote);
        }

        let changed = dropUntouchedStarter;
        for (const remoteNote of validRemote) {
            const existing = byId.get(remoteNote.id);
            if (!existing) {
                byId.set(remoteNote.id, remoteNote);
                changed = true;
            } else if (remoteNote.updatedAt > existing.updatedAt) {
                byId.set(remoteNote.id, remoteNote);
                changed = true;
            }
        }

        const cutoff = Date.now() - TOMBSTONE_TTL_MS;
        const merged = Array.from(byId.values())
            .filter((n) => !n.deletedAt || n.updatedAt > cutoff)
            .sort((a, b) => b.updatedAt - a.updatedAt);

        notes = merged;
        ensureActiveNote();
        save();

        return { changed, notes: getAllNotesRaw() };
    }

    function resetToEmpty() {
        const fresh = makeNote('Untitled Note', '', { isStarter: true });
        notes = [fresh];
        activeId = fresh.id;
        save();
        return fresh;
    }

    load();

    return {
        getNotes,
        getAllNotesRaw,
        getSyncableNotes,
        getActiveNote,
        selectNote,
        createNote,
        updateActiveContent,
        renameNote,
        deleteNote,
        filterNotes,
        mergeRemoteNotes,
        resetToEmpty,
        save,
    };
}
