import { STORAGE_KEYS, storageGet, storageGetJSON, storageSetJSON } from './storage.js';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `note-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeNote(title = 'Untitled Note', content = '', { isStarter = false, fromRemote = false, pinned = false, tag = '' } = {}) {
    const now = Date.now();
    return {
        id: generateId(),
        title: title.trim() || 'Untitled Note',
        content,
        pinned: Boolean(pinned),
        tag: typeof tag === 'string' ? tag.trim().slice(0, 32) : '',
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
        pinned: Boolean(item.pinned),
        tag: typeof item.tag === 'string' ? item.tag.trim().slice(0, 32) : '',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
        deletedAt: typeof item.deletedAt === 'number' ? item.deletedAt : null,
        isStarter: Boolean(item.isStarter),
        fromRemote: Boolean(item.fromRemote),
    };
}

function isBlankUntitled(note) {
    return Boolean(
        note &&
        !note.deletedAt &&
        !note.pinned &&
        !note.tag &&
        note.title === 'Untitled Note' &&
        note.content === ''
    );
}

function sortNotesList(list) {
    return [...list].sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) {
            return a.pinned ? -1 : 1;
        }
        return b.updatedAt - a.updatedAt;
    });
}

/**
 * Create a multi-note store backed by localStorage with Pin, Tags, Trash, and sync merge support.
 */
export function createNotesStore() {
    let notes = [];
    let purgedIds = [];
    let activeId = null;

    function activeNotes() {
        return sortNotesList(notes.filter((note) => !note.deletedAt));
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
            purgedIds = Array.isArray(saved.purgedIds)
                ? saved.purgedIds.filter((id) => typeof id === 'string')
                : [];
            const purgedSet = new Set(purgedIds);
            notes = saved.notes
                .filter(isValidNote)
                .map(normalizeNote)
                .filter((n) => !purgedSet.has(n.id));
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
        return storageSetJSON(STORAGE_KEYS.NOTES, { notes, purgedIds, activeId });
    }

    function getNotes() {
        return activeNotes();
    }

    function getTrashedNotes() {
        return [...notes.filter((note) => Boolean(note.deletedAt))].sort(
            (a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)
        );
    }

    function getTrashCount() {
        return notes.filter((note) => Boolean(note.deletedAt)).length;
    }

    function getAllNotesRaw() {
        return notes.map((note) => ({ ...note }));
    }

    function getSyncableNotes() {
        const syncable = notes
            .filter((note) => {
                if (note.isStarter) return false;
                if (isBlankUntitled(note) && !note.fromRemote) return false;
                return true;
            })
            .map((note) => ({ ...note }));

        for (const id of purgedIds) {
            syncable.push({ id, title: '', content: '', purged: true });
        }
        return syncable;
    }

    function clearPurgedIds(idsToClear) {
        if (purgedIds.length === 0) return;
        if (Array.isArray(idsToClear)) {
            const clearSet = new Set(idsToClear);
            const next = purgedIds.filter((id) => !clearSet.has(id));
            if (next.length === purgedIds.length) return;
            purgedIds = next;
        } else {
            purgedIds = [];
        }
        save();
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

    function createNote(title = 'Untitled Note', content = '', options = {}) {
        const visibleCount = activeNotes().length;
        const nextTitle = title.trim() || `Untitled Note ${visibleCount + 1}`;
        const note = makeNote(nextTitle, content, {
            pinned: Boolean(options.pinned),
            tag: options.tag || '',
        });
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

    function togglePin(id) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return null;
        target.pinned = !target.pinned;
        target.updatedAt = Date.now();
        target.isStarter = false;
        save();
        return target;
    }

    function setTag(id, tag) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return null;
        target.tag = (tag || '').trim().slice(0, 32);
        target.updatedAt = Date.now();
        target.isStarter = false;
        save();
        return target;
    }

    function clearTag(tag) {
        const target = (tag || '').trim().toLowerCase();
        if (!target) return 0;
        const now = Date.now();
        let updated = 0;
        for (const note of notes) {
            if (note.tag && note.tag.toLowerCase() === target) {
                note.tag = '';
                note.updatedAt = now;
                note.isStarter = false;
                updated += 1;
            }
        }
        if (updated > 0) save();
        return updated;
    }

    function deleteNote(id) {
        const target = activeNotes().find((note) => note.id === id);
        if (!target) return getActiveNote();

        const now = Date.now();
        target.deletedAt = now;
        target.updatedAt = now;
        target.pinned = false;

        ensureActiveNote();
        save();
        return getActiveNote();
    }

    function restoreNote(id) {
        const target = notes.find((note) => note.id === id && Boolean(note.deletedAt));
        if (!target) return null;
        target.deletedAt = null;
        target.updatedAt = Date.now();
        target.isStarter = false;
        activeId = target.id;
        save();
        return target;
    }

    function purgeNote(id) {
        const idx = notes.findIndex((note) => note.id === id);
        if (idx === -1) return false;
        notes.splice(idx, 1);
        if (!purgedIds.includes(id)) {
            purgedIds.push(id);
        }
        ensureActiveNote();
        save();
        return true;
    }

    function emptyTrash() {
        const trashed = notes.filter((n) => Boolean(n.deletedAt));
        if (trashed.length === 0) return false;
        for (const n of trashed) {
            if (!purgedIds.includes(n.id)) purgedIds.push(n.id);
        }
        notes = notes.filter((n) => !n.deletedAt);
        ensureActiveNote();
        save();
        return true;
    }

    function filterNotes(query, tagFilter = '') {
        const q = (query || '').trim().toLowerCase();
        const tag = (tagFilter || '').trim().toLowerCase();
        return activeNotes().filter((note) => {
            if (tag && note.tag.toLowerCase() !== tag) return false;
            if (!q) return true;
            return (
                note.title.toLowerCase().includes(q) ||
                note.content.toLowerCase().includes(q) ||
                note.tag.toLowerCase().includes(q)
            );
        });
    }

    function mergeRemoteNotes(remoteList, remotePurgedIds = []) {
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
            (visibleLocal[0].isStarter || isBlankUntitled(visibleLocal[0]));

        const purgedSet = new Set([
            ...purgedIds,
            ...(Array.isArray(remotePurgedIds) ? remotePurgedIds.filter((id) => typeof id === 'string') : []),
        ]);
        const byId = new Map();
        let changed = dropUntouchedStarter;
        for (const localNote of notes) {
            if (dropUntouchedStarter && localNote.id === visibleLocal[0].id) {
                continue;
            }
            if (purgedSet.has(localNote.id)) {
                changed = true;
                continue;
            }
            byId.set(localNote.id, localNote);
        }

        for (const remoteNote of validRemote) {
            if (purgedSet.has(remoteNote.id)) continue;
            const existing = byId.get(remoteNote.id);
            if (!existing || remoteNote.updatedAt > existing.updatedAt) {
                byId.set(remoteNote.id, remoteNote);
                changed = true;
            }
        }

        const cutoff = Date.now() - TOMBSTONE_TTL_MS;
        notes = sortNotesList(
            Array.from(byId.values()).filter((n) => !n.deletedAt || n.updatedAt > cutoff)
        );
        ensureActiveNote();
        save();

        return { changed, notes: getAllNotesRaw() };
    }

    function resetToEmpty() {
        const fresh = makeNote('Untitled Note', '', { isStarter: true });
        notes = [fresh];
        purgedIds = [];
        activeId = fresh.id;
        save();
        return fresh;
    }

    load();

    return {
        getNotes,
        getTrashedNotes,
        getTrashCount,
        getAllNotesRaw,
        getSyncableNotes,
        clearPurgedIds,
        getActiveNote,
        selectNote,
        createNote,
        updateActiveContent,
        renameNote,
        togglePin,
        setTag,
        clearTag,
        deleteNote,
        restoreNote,
        purgeNote,
        emptyTrash,
        filterNotes,
        mergeRemoteNotes,
        resetToEmpty,
        save,
    };
}
