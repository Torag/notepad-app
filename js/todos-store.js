import { STORAGE_KEYS } from './storage.js';
import { cleanTimestamp, createCollection, generateId, stripNullChars } from './collection-store.js';

function normalizeTodo(item) {
    if (typeof item.text !== 'string') return null;
    const text = stripNullChars(item.text).trim().slice(0, 300);
    if (!text) return null;
    return {
        id: item.id,
        text,
        completed: Boolean(item.completed),
        dueAt: cleanTimestamp(item.dueAt, null),
        notifiedAt: cleanTimestamp(item.notifiedAt, null),
    };
}

function sortTodos(list) {
    return [...list].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const aDue = a.dueAt ?? Number.MAX_SAFE_INTEGER;
        const bDue = b.dueAt ?? Number.MAX_SAFE_INTEGER;
        if (aDue !== bDue) return aDue - bDue;
        return b.updatedAt - a.updatedAt;
    });
}

/**
 * Create a localStorage-backed To-Do & Reminders store with cloud merge support.
 */
export function createTodosStore() {
    const collection = createCollection({ key: STORAGE_KEYS.TODOS, normalize: normalizeTodo });
    collection.load();

    function activeTodos() {
        return sortTodos(collection.all().filter((t) => !t.deletedAt));
    }

    function getActive(id) {
        const target = collection.get(id);
        return target && !target.deletedAt ? target : null;
    }

    function change(id, apply) {
        const target = getActive(id);
        if (!target) return null;
        apply(target);
        collection.touch(target);
        collection.commit();
        return target;
    }

    function getTodos(filter = 'all') {
        const active = activeTodos();
        if (filter === 'active') return active.filter((t) => !t.completed);
        if (filter === 'done') return active.filter((t) => t.completed);
        return active;
    }

    function addTodo({ text, dueAt = null }) {
        const now = Date.now();
        const item = collection.clean({
            id: generateId('todo'),
            text: text || '',
            completed: false,
            dueAt,
            createdAt: now,
            updatedAt: now,
        });
        if (!item) return null;
        collection.insert(item);
        collection.commit();
        return item;
    }

    function toggleTodo(id) {
        return change(id, (t) => {
            t.completed = !t.completed;
        });
    }

    function updateTodo(id, { text, dueAt }) {
        const target = getActive(id);
        if (!target) return null;
        const cleaned = typeof text === 'string' ? stripNullChars(text).trim().slice(0, 300) : target.text;
        if (!cleaned) return null;
        const nextDue = dueAt !== undefined ? cleanTimestamp(dueAt, null) : target.dueAt;
        return change(id, (t) => {
            if (nextDue !== t.dueAt) t.notifiedAt = null;
            t.text = cleaned;
            t.dueAt = nextDue;
        });
    }

    function snoozeTodo(id, minutes = 10) {
        return change(id, (t) => {
            t.dueAt = Date.now() + minutes * 60 * 1000;
            t.notifiedAt = null;
        });
    }

    function markNotified(id) {
        return change(id, (t) => {
            t.notifiedAt = Date.now();
        });
    }

    function deleteTodo(id) {
        return Boolean(
            change(id, (t) => {
                t.deletedAt = Date.now();
            })
        );
    }

    function clearCompleted() {
        const done = activeTodos().filter((t) => t.completed);
        for (const t of done) {
            collection.touch(t);
            t.deletedAt = t.updatedAt;
        }
        if (done.length > 0) collection.commit();
        return done.length > 0;
    }

    /** Bring deleted tasks back, for Undo. */
    function restoreTodos(ids) {
        const deleted = ids.map((id) => collection.get(id)).filter((t) => t?.deletedAt);
        for (const t of deleted) {
            collection.touch(t);
            t.deletedAt = null;
        }
        if (deleted.length > 0) collection.commit();
        return deleted.length;
    }

    function getDueReminders(now = Date.now()) {
        return activeTodos().filter(
            (t) => !t.completed && t.dueAt !== null && t.notifiedAt === null && t.dueAt <= now
        );
    }

    function mergeRemoteTodos(remoteList) {
        if (!Array.isArray(remoteList)) return { changed: false, saved: true };
        const changed = collection.mergeRemote(remoteList);
        return { changed, saved: collection.commit() };
    }

    function importTodos(list) {
        for (const raw of list) {
            const item = collection.clean({ ...raw, syncedAt: null });
            const local = item && collection.get(item.id);
            if (item && (!local || item.updatedAt > local.updatedAt)) collection.insert(item);
        }
        return collection.commit();
    }

    return {
        storageKey: STORAGE_KEYS.TODOS,
        getTodos,
        getAllTodosRaw: () => collection.all().map((t) => ({ ...t })),
        getUnsynced: () => collection.unsynced().map((t) => ({ ...t })),
        hasUnsyncedChanges: () => collection.unsynced().length > 0,
        getActiveCount: () => getTodos('active').length,
        addTodo,
        toggleTodo,
        updateTodo,
        snoozeTodo,
        markNotified,
        deleteTodo,
        clearCompleted,
        restoreTodos,
        getDueReminders,
        mergeRemoteTodos,
        importTodos,
        resetToEmpty: () => collection.reset(),
        refresh: collection.refresh,
    };
}
