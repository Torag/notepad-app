import { STORAGE_KEYS, storageGetJSON, storageSetJSON } from './storage.js';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `todo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isValidTodo(item) {
    return (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.text === 'string'
    );
}

function normalizeTodo(item) {
    const now = Date.now();
    return {
        id: item.id,
        text: item.text,
        completed: Boolean(item.completed),
        dueAt: typeof item.dueAt === 'number' && Number.isFinite(item.dueAt) ? item.dueAt : null,
        notifiedAt: typeof item.notifiedAt === 'number' && Number.isFinite(item.notifiedAt) ? item.notifiedAt : null,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
        deletedAt: typeof item.deletedAt === 'number' ? item.deletedAt : null,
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
    let todos = [];

    function load() {
        const saved = storageGetJSON(STORAGE_KEYS.TODOS, null);
        if (Array.isArray(saved)) {
            todos = sortTodos(saved.filter(isValidTodo).map(normalizeTodo));
        }
    }

    function save() {
        return storageSetJSON(STORAGE_KEYS.TODOS, todos);
    }

    function activeTodos() {
        return todos.filter((t) => !t.deletedAt);
    }

    function getTodos(filter = 'all') {
        const active = activeTodos();
        if (filter === 'active') return active.filter((t) => !t.completed);
        if (filter === 'done') return active.filter((t) => t.completed);
        return active;
    }

    function getAllTodosRaw() {
        return todos.map((t) => ({ ...t }));
    }

    function getActiveCount() {
        return activeTodos().filter((t) => !t.completed).length;
    }

    function addTodo({ text, dueAt = null }) {
        const cleaned = (text || '').trim().slice(0, 300);
        if (!cleaned) return null;
        const now = Date.now();
        const item = {
            id: generateId(),
            text: cleaned,
            completed: false,
            dueAt: typeof dueAt === 'number' && Number.isFinite(dueAt) ? Math.trunc(dueAt) : null,
            notifiedAt: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
        };
        todos = sortTodos([item, ...todos]);
        save();
        return item;
    }

    function toggleTodo(id) {
        const target = activeTodos().find((t) => t.id === id);
        if (!target) return null;
        target.completed = !target.completed;
        target.updatedAt = Date.now();
        todos = sortTodos(todos);
        save();
        return target;
    }

    function updateTodo(id, { text, dueAt }) {
        const target = activeTodos().find((t) => t.id === id);
        if (!target) return null;
        const cleaned = typeof text === 'string' ? text.trim().slice(0, 300) : target.text;
        if (!cleaned) return null;

        const nextDue =
            dueAt !== undefined
                ? typeof dueAt === 'number' && Number.isFinite(dueAt)
                    ? Math.trunc(dueAt)
                    : null
                : target.dueAt;

        if (nextDue !== target.dueAt) {
            target.notifiedAt = null;
        }
        target.text = cleaned;
        target.dueAt = nextDue;
        target.updatedAt = Date.now();
        todos = sortTodos(todos);
        save();
        return target;
    }

    function snoozeTodo(id, minutes = 10) {
        const target = activeTodos().find((t) => t.id === id);
        if (!target) return null;
        const now = Date.now();
        target.dueAt = now + minutes * 60 * 1000;
        target.notifiedAt = null;
        target.updatedAt = now;
        todos = sortTodos(todos);
        save();
        return target;
    }

    function markNotified(id) {
        const target = activeTodos().find((t) => t.id === id);
        if (!target) return null;
        const now = Date.now();
        target.notifiedAt = now;
        target.updatedAt = now;
        save();
        return target;
    }

    function deleteTodo(id) {
        const target = activeTodos().find((t) => t.id === id);
        if (!target) return false;
        const now = Date.now();
        target.deletedAt = now;
        target.updatedAt = now;
        save();
        return true;
    }

    function clearCompleted() {
        const now = Date.now();
        let changed = false;
        for (const t of activeTodos()) {
            if (t.completed) {
                t.deletedAt = now;
                t.updatedAt = now;
                changed = true;
            }
        }
        if (changed) save();
        return changed;
    }

    function getDueReminders(now = Date.now()) {
        return activeTodos().filter(
            (t) => !t.completed && t.dueAt !== null && t.notifiedAt === null && t.dueAt <= now
        );
    }

    function mergeRemoteTodos(remoteList) {
        if (!Array.isArray(remoteList)) {
            return { changed: false, todos: getAllTodosRaw() };
        }

        const validRemote = remoteList.filter(isValidTodo).map(normalizeTodo);
        const byId = new Map();
        for (const localTodo of todos) {
            byId.set(localTodo.id, localTodo);
        }

        let changed = false;
        for (const remoteTodo of validRemote) {
            const existing = byId.get(remoteTodo.id);
            if (!existing || remoteTodo.updatedAt > existing.updatedAt) {
                byId.set(remoteTodo.id, remoteTodo);
                changed = true;
            }
        }

        const cutoff = Date.now() - TOMBSTONE_TTL_MS;
        todos = sortTodos(
            Array.from(byId.values()).filter((t) => !t.deletedAt || t.updatedAt > cutoff)
        );
        save();
        return { changed, todos: getAllTodosRaw() };
    }

    function resetToEmpty() {
        todos = [];
        save();
    }

    load();

    return {
        getTodos,
        getAllTodosRaw,
        getActiveCount,
        addTodo,
        toggleTodo,
        updateTodo,
        snoozeTodo,
        markNotified,
        deleteTodo,
        clearCompleted,
        getDueReminders,
        mergeRemoteTodos,
        resetToEmpty,
        save,
    };
}
