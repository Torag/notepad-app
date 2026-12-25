import { STORAGE_KEYS, storageGet } from './storage.js';
import { createCollection, generateId, stripNullChars } from './collection-store.js';

const UNTITLED = 'Untitled Note';

function normalizeTag(tag) {
    return typeof tag === 'string' ? tag.trim().slice(0, 32) : '';
}

export function isValidNote(item) {
    return Boolean(
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string'
    );
}

function normalizeNote(item) {
    if (!isValidNote(item)) return null;
    return {
        id: item.id,
        title: stripNullChars(item.title),
        // Text areas only use \n; keeping \r\n would make unchanged notes look edited
        content: stripNullChars(item.content).replace(/\r\n?/g, '\n'),
        pinned: Boolean(item.pinned),
        tag: normalizeTag(item.tag),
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
        note.title === UNTITLED &&
        note.content === ''
    );
}

function isSyncable(note) {
    if (note.isStarter) return false;
    return !(isBlankUntitled(note) && !note.fromRemote);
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
    const collection = createCollection({
        key: STORAGE_KEYS.NOTES,
        field: 'notes',
        normalize: normalizeNote,
    });
    let activeId = null;

    function makeNote(title = UNTITLED, content = '', { isStarter = false, pinned = false, tag = '' } = {}) {
        const now = Date.now();
        return collection.clean({
            id: generateId('note'),
            title: title.trim() || UNTITLED,
            content,
            pinned,
            tag,
            isStarter,
            createdAt: now,
            updatedAt: now,
        });
    }

    function activeNotes() {
        return sortNotesList(collection.all().filter((note) => !note.deletedAt));
    }

    function ensureActiveNote() {
        const visible = activeNotes();
        if (visible.length === 0) {
            activeId = collection.insert(makeNote(UNTITLED, '', { isStarter: true })).id;
        } else if (!visible.some((note) => note.id === activeId)) {
            activeId = visible[0].id;
        }
    }

    function save() {
        collection.setExtra({ activeId });
        const ok = collection.commit();
        // Another tab may have deleted the note that is open here
        ensureActiveNote();
        return ok;
    }

    function load() {
        const saved = collection.load();
        if (saved) {
            const savedActive = collection.getExtra().activeId || saved.activeId;
            activeId = typeof savedActive === 'string' ? savedActive : null;
        }

        if (activeNotes().length === 0) {
            const legacyContent = storageGet(STORAGE_KEYS.LEGACY_CONTENT);
            const hasLegacy = !saved && typeof legacyContent === 'string' && legacyContent.length > 0;
            const initial = makeNote(UNTITLED, hasLegacy ? legacyContent : '', { isStarter: !hasLegacy });
            activeId = collection.insert(initial).id;
            save();
            return;
        }

        ensureActiveNote();
        const visible = activeNotes();
        if (visible.length === 1 && isBlankUntitled(visible[0]) && !visible[0].fromRemote) {
            visible[0].isStarter = true;
        }
    }

    function getTrashedNotes() {
        return collection
            .all()
            .filter((note) => Boolean(note.deletedAt))
            .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
    }

    function getActiveNote() {
        const visible = activeNotes();
        return visible.find((note) => note.id === activeId) || visible[0];
    }

    function selectNote(id) {
        const target = collection.get(id);
        if (!target || target.deletedAt) return null;
        activeId = target.id;
        save();
        return target;
    }

    /**
     * Create a note and make it active. With `requireSave`, returns null (and creates nothing)
     * when the browser has no room to store it.
     */
    function createNote(title = UNTITLED, content = '', { pinned = false, tag = '', requireSave = false } = {}) {
        const nextTitle = title.trim() || `${UNTITLED} ${activeNotes().length + 1}`;
        const note = makeNote(nextTitle, content, { pinned, tag });
        const previousActiveId = activeId;
        collection.insert(note);
        activeId = note.id;
        if (!save() && requireSave) {
            collection.remove(note.id);
            activeId = previousActiveId;
            ensureActiveNote();
            return null;
        }
        return note;
    }

    /** Apply a change to a visible note. Does nothing when the values are already the same. */
    function change(id, patch) {
        const target = collection.get(id);
        if (!target || target.deletedAt) return null;
        if (Object.entries(patch).some(([field, value]) => target[field] !== value)) {
            Object.assign(target, patch, { isStarter: false });
            collection.touch(target);
            save();
        }
        return target;
    }

    function updateActiveContent(content) {
        const active = getActiveNote();
        if (!active) return false;
        const next = stripNullChars(content);
        // Saving unchanged text must not make this copy look newer than an edit from another device
        if (active.content !== next) {
            active.content = next;
            active.isStarter = false;
            collection.touch(active);
        }
        return save();
    }

    function renameNote(id, newTitle) {
        return change(id, { title: stripNullChars(newTitle).trim() || UNTITLED });
    }

    function togglePin(id) {
        const target = collection.get(id);
        return target ? change(id, { pinned: !target.pinned }) : null;
    }

    function setTag(id, tag) {
        return change(id, { tag: normalizeTag(tag) });
    }

    function clearTag(tag) {
        const wanted = (tag || '').trim().toLowerCase();
        if (!wanted) return 0;
        const tagged = collection.all().filter((note) => note.tag.toLowerCase() === wanted);
        for (const note of tagged) {
            note.tag = '';
            note.isStarter = false;
            collection.touch(note);
        }
        if (tagged.length > 0) save();
        return tagged.length;
    }

    function deleteNote(id) {
        const target = collection.get(id);
        if (target && !target.deletedAt) {
            collection.touch(target);
            target.deletedAt = target.updatedAt;
            target.pinned = false;
            ensureActiveNote();
            save();
        }
        return getActiveNote();
    }

    function restoreNote(id) {
        const target = collection.get(id);
        if (!target || !target.deletedAt) return null;
        target.deletedAt = null;
        target.isStarter = false;
        collection.touch(target);
        activeId = target.id;
        dropUntouchedStarter();
        save();
        return target;
    }

    /** Whether there is only the empty note that the app starts with. */
    function isUntouched() {
        const visible = activeNotes();
        return visible.length === 1 && isBlankUntitled(visible[0]);
    }

    function purgeNote(id) {
        if (!collection.remove(id, { tellServer: true })) return false;
        ensureActiveNote();
        save();
        return true;
    }

    function emptyTrash() {
        const trashed = getTrashedNotes();
        for (const note of trashed) collection.remove(note.id, { tellServer: true });
        if (trashed.length === 0) return false;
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

    /** Remove the empty note a fresh install starts with, once real notes arrive. */
    function dropUntouchedStarter() {
        const visible = activeNotes();
        const starters = visible.filter((n) => n.isStarter && isBlankUntitled(n) && !n.fromRemote);
        if (starters.length === 0 || starters.length === visible.length) return false;
        for (const note of starters) collection.remove(note.id);
        return true;
    }

    function mergeRemoteNotes(remoteList, remotePurgedIds = []) {
        if (!Array.isArray(remoteList)) return { changed: false, saved: true };
        const incoming = remoteList.filter(isValidNote).map((n) => ({ ...n, isStarter: false, fromRemote: true }));
        let changed = collection.mergeRemote(incoming, Array.isArray(remotePurgedIds) ? remotePurgedIds : []);
        if (dropUntouchedStarter()) changed = true;
        ensureActiveNote();
        return { changed, saved: save() };
    }

    /** Merge a backup file. Returns how many notes were added or updated, and whether they were stored. */
    function importNotes(list) {
        const sameNote = (a) => (b) =>
            b.title === a.title && b.content === a.content && Boolean(a.deletedAt) === Boolean(b.deletedAt);
        let imported = 0;
        for (const raw of list) {
            const note = isValidNote(raw) ? collection.clean({ ...raw, syncedAt: null, fromRemote: false }) : null;
            if (!note || (note.isStarter && isBlankUntitled(note))) continue;
            const local = collection.get(note.id);
            if (local) {
                if (note.updatedAt <= local.updatedAt) continue;
                collection.insert(note);
            } else {
                if (collection.all().some(sameNote(note))) continue;
                // An id that was deleted for good stays blocked on the server, so bring the note back as a new one
                if (collection.isRemoved(note.id)) note.id = generateId('note');
                if (note.deletedAt) {
                    collection.touch(note);
                    note.deletedAt = note.updatedAt;
                }
                collection.insert(note);
            }
            imported += 1;
        }
        dropUntouchedStarter();
        ensureActiveNote();
        return { imported, saved: save() };
    }

    function resetToEmpty() {
        const fresh = makeNote(UNTITLED, '', { isStarter: true });
        activeId = fresh.id;
        collection.reset([fresh]);
        return fresh;
    }

    load();

    return {
        storageKey: STORAGE_KEYS.NOTES,
        getNotes: activeNotes,
        getTrashedNotes,
        getTrashCount: () => getTrashedNotes().length,
        getAllNotesRaw: () => collection.all().map((note) => ({ ...note })),
        getUnsynced: () => collection.unsynced(isSyncable).map((note) => ({ ...note })),
        getPendingPurges: () => collection.pendingRemovals(),
        confirmPurges: (ids) => collection.confirmRemovals(ids),
        hasUnsyncedChanges: () =>
            collection.unsynced(isSyncable).length > 0 || collection.pendingRemovals().length > 0,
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
        isUntouched,
        purgeNote,
        emptyTrash,
        filterNotes,
        mergeRemoteNotes,
        importNotes,
        resetToEmpty,
        refresh() {
            const changed = collection.refresh();
            ensureActiveNote();
            return changed;
        },
        save,
    };
}
