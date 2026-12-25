import { storageGet, storageSet } from './storage.js';

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const MAX_TIMESTAMP = 8.64e15;
const MAX_REMOVED_REMEMBERED = 1000;

// Values in the `removed` map: the id is gone for good, and the server either still has to be told or not.
const REMOVAL_PENDING = 1;
const REMOVAL_DONE = 2;

export function generateId(prefix = 'item') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Return a usable millisecond timestamp, or the fallback for anything the server could not store. */
export function cleanTimestamp(value, fallback) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_TIMESTAMP
        ? Math.trunc(value)
        : fallback;
}

/** Postgres text columns cannot hold null characters. */
export function stripNullChars(value) {
    return typeof value === 'string' ? value.replace(/\u0000/g, '') : '';
}

/**
 * A list of records in localStorage that is safe to use from several tabs and to sync with the server.
 *
 * - Every record has `id`, `updatedAt`, `deletedAt` and `syncedAt`. The newest `updatedAt` wins.
 * - `syncedAt` is the `updatedAt` the server last confirmed, so `syncedAt !== updatedAt` means "unsynced".
 * - Each write first merges what another tab may have written, so tabs never overwrite each other.
 * - `epoch` goes up whenever the data is wiped (e.g. sign-out); other tabs then drop their copy too.
 *
 * @param {object} params
 * @param {string} params.key localStorage key
 * @param {string} [params.field] property that holds the list in the saved JSON
 * @param {(item: any) => object|null} params.normalize returns a clean record, or null when invalid
 */
export function createCollection({ key, field = 'items', normalize }) {
    let items = new Map();
    let removed = {};
    let epoch = 0;
    let extra = {};
    let lastRaw = null;
    let externalChange = false;

    function clean(item) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) return null;
        const record = normalize(item);
        if (!record) return null;
        const now = Date.now();
        record.id = item.id;
        record.createdAt = cleanTimestamp(item.createdAt, now);
        record.updatedAt = cleanTimestamp(item.updatedAt, now);
        record.deletedAt = cleanTimestamp(item.deletedAt, null);
        record.syncedAt = cleanTimestamp(item.syncedAt, null);
        return record;
    }

    function isExpired(record) {
        return Boolean(record.deletedAt) && record.updatedAt <= Date.now() - TOMBSTONE_TTL_MS;
    }

    function parse(raw) {
        if (!raw) return null;
        let data;
        try {
            data = JSON.parse(raw);
        } catch {
            return null;
        }
        const list = Array.isArray(data) ? data : data && Array.isArray(data[field]) ? data[field] : null;
        if (!list) return null;

        const removedOnDisk = {};
        if (data.removed && typeof data.removed === 'object') {
            for (const [id, state] of Object.entries(data.removed)) {
                removedOnDisk[id] = state === REMOVAL_DONE ? REMOVAL_DONE : REMOVAL_PENDING;
            }
        }
        // Saved by earlier versions of the app
        if (Array.isArray(data.purgedIds)) {
            for (const id of data.purgedIds) {
                if (typeof id === 'string') removedOnDisk[id] = REMOVAL_PENDING;
            }
        }
        return {
            list: list.map(clean).filter(Boolean),
            removed: removedOnDisk,
            epoch: Number.isSafeInteger(data.epoch) ? data.epoch : 0,
            extra: data.extra && typeof data.extra === 'object' ? data.extra : {},
            legacy: data,
        };
    }

    function absorb(raw) {
        if (raw === lastRaw) return;
        lastRaw = raw;
        const disk = parse(raw);
        if (!disk || disk.epoch < epoch) return;

        if (disk.epoch > epoch) {
            epoch = disk.epoch;
            removed = disk.removed;
            items = new Map(disk.list.filter((r) => !removed[r.id]).map((r) => [r.id, r]));
            externalChange = true;
            return;
        }

        for (const [id, state] of Object.entries(disk.removed)) {
            removed[id] = Math.max(removed[id] || 0, state);
            if (items.delete(id)) externalChange = true;
        }
        for (const record of disk.list) {
            if (removed[record.id]) continue;
            const local = items.get(record.id);
            if (!local) {
                if (isExpired(record)) continue;
                items.set(record.id, record);
                externalChange = true;
            } else if (record.updatedAt > local.updatedAt) {
                items.set(record.id, record);
                externalChange = true;
            } else if (record.updatedAt === local.updatedAt && record.syncedAt === record.updatedAt) {
                local.syncedAt = local.updatedAt;
            }
        }
    }

    function write() {
        const done = Object.keys(removed).filter((id) => removed[id] === REMOVAL_DONE);
        for (const id of done.slice(0, Math.max(0, done.length - MAX_REMOVED_REMEMBERED))) {
            delete removed[id];
        }
        const raw = JSON.stringify({ [field]: [...items.values()], removed, epoch, extra });
        if (!storageSet(key, raw)) return false;
        lastRaw = raw;
        return true;
    }

    /** Merge other tabs' changes, then save. Returns false when the browser refused to store it. */
    function commit() {
        absorb(storageGet(key));
        return write();
    }

    /** Read the saved data for the first time. Returns the raw parsed value, or null when nothing is saved. */
    function load() {
        lastRaw = storageGet(key);
        const disk = parse(lastRaw);
        if (!disk) return null;
        epoch = disk.epoch;
        removed = disk.removed;
        extra = disk.extra;
        items = new Map(disk.list.filter((r) => !removed[r.id]).map((r) => [r.id, r]));
        return disk.legacy;
    }

    function insert(record) {
        delete removed[record.id];
        items.set(record.id, record);
        return record;
    }

    /** Mark a record as changed now. Always moves forward, even if another device's clock runs fast. */
    function touch(record) {
        record.updatedAt = Math.max(Date.now(), record.updatedAt + 1);
        return record;
    }

    /** Remove a record completely. With `tellServer`, the server is asked to remove it as well. */
    function remove(id, { tellServer = false } = {}) {
        if (!items.delete(id)) return false;
        removed[id] = tellServer ? REMOVAL_PENDING : REMOVAL_DONE;
        return true;
    }

    function pendingRemovals() {
        return Object.keys(removed).filter((id) => removed[id] === REMOVAL_PENDING);
    }

    function confirmRemovals(ids) {
        for (const id of ids) {
            if (removed[id]) removed[id] = REMOVAL_DONE;
        }
    }

    function unsynced(isSyncable = () => true) {
        return [...items.values()].filter((r) => r.syncedAt !== r.updatedAt && isSyncable(r));
    }

    /**
     * Merge the server's list. Does not save; call commit() afterwards.
     * @returns {boolean} whether anything the user can see changed
     */
    function mergeRemote(remoteList, remoteRemovedIds = []) {
        let changed = false;
        for (const id of remoteRemovedIds) {
            if (typeof id !== 'string') continue;
            removed[id] = REMOVAL_DONE;
            if (items.delete(id)) changed = true;
        }
        for (const raw of remoteList) {
            const remote = clean(raw);
            if (!remote || removed[remote.id]) continue;
            remote.syncedAt = remote.updatedAt;
            const local = items.get(remote.id);
            if (!local) {
                // The server keeps old deletions; bringing them back here would count as a change on every sync.
                if (isExpired(remote)) continue;
                items.set(remote.id, remote);
                changed = true;
            } else if (remote.updatedAt > local.updatedAt) {
                items.set(remote.id, remote);
                changed = true;
            } else if (remote.updatedAt === local.updatedAt) {
                local.syncedAt = local.updatedAt;
            }
        }
        for (const [id, record] of items) {
            if (isExpired(record) && record.syncedAt === record.updatedAt) {
                items.delete(id);
                changed = true;
            }
        }
        return changed;
    }

    /** Wipe everything here and in other open tabs. */
    function reset(records = []) {
        const disk = parse(storageGet(key));
        epoch = Math.max(epoch, disk ? disk.epoch : 0) + 1;
        removed = {};
        extra = {};
        items = new Map(records.map((r) => [r.id, r]));
        return write();
    }

    return {
        key,
        load,
        commit,
        reset,
        insert,
        touch,
        remove,
        clean,
        get: (id) => items.get(id),
        all: () => [...items.values()],
        isRemoved: (id) => Boolean(removed[id]),
        pendingRemovals,
        confirmRemovals,
        unsynced,
        mergeRemote,
        getExtra: () => extra,
        setExtra: (next) => {
            extra = next;
        },
        /** Pick up another tab's changes. Returns true once per change so the caller can redraw. */
        refresh() {
            absorb(storageGet(key));
            const changed = externalChange;
            externalChange = false;
            return changed;
        },
    };
}
