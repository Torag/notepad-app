import { STORAGE_KEYS } from './storage.js';
import { createCollection, stripNullChars } from './collection-store.js';

const DEFAULT_TAGS = [
    { id: 'work', name: 'Work', color: '#0066cc' },
    { id: 'personal', name: 'Personal', color: '#16a34a' },
    { id: 'idea', name: 'Idea', color: '#d97706' },
    { id: 'urgent', name: 'Urgent', color: '#d92d20' },
];

const FALLBACK_COLORS = ['#0066cc', '#16a34a', '#d97706', '#d92d20', '#7c3aed', '#0891b2', '#db2777'];

// Built-in tags nobody changed, and tags guessed from a note, must lose to any real tag from another device.
const STAMP_DEFAULT = 0;
const STAMP_GUESSED = 1;

function normalizeHex(color, fallback = '#3b82f6') {
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())
        ? color.trim().toLowerCase()
        : fallback;
}

function normalizeTag(item) {
    if (typeof item.name !== 'string') return null;
    const name = stripNullChars(item.name).trim().slice(0, 24);
    if (!name) return null;
    return { id: item.id, name, color: normalizeHex(item.color) };
}

/** Build a tag id from its name. Keeps letters of every script, so Bangla names stay readable. */
function makeTagId(name) {
    const slug = name
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);
    return slug || `tag-${Date.now().toString(36)}`;
}

/**
 * Create a tag store supporting custom tag creation, deletion and sync.
 */
export function createTagsStore() {
    const collection = createCollection({
        key: STORAGE_KEYS.TAGS,
        normalize: normalizeTag,
    });

    function makeTag(tag, stamp) {
        return collection.clean({ ...tag, createdAt: stamp, updatedAt: stamp });
    }

    function defaults() {
        return DEFAULT_TAGS.map((t) => makeTag(t, STAMP_DEFAULT));
    }

    const saved = collection.load();
    if (!saved) {
        for (const tag of defaults()) collection.insert(tag);
    } else if (Array.isArray(saved)) {
        // Saved by an earlier version, without timestamps
        for (const tag of collection.all()) {
            const isDefault = DEFAULT_TAGS.some((d) => d.id === tag.id);
            const stamp = isDefault ? STAMP_DEFAULT : STAMP_GUESSED;
            tag.createdAt = stamp;
            tag.updatedAt = stamp;
        }
    }

    const isSyncable = (tag) => tag.updatedAt !== STAMP_DEFAULT;

    function liveTags() {
        return collection.all().filter((t) => !t.deletedAt);
    }

    function nextColor() {
        return FALLBACK_COLORS[liveTags().length % FALLBACK_COLORS.length];
    }

    function findTag(idOrName) {
        const key = (idOrName || '').trim().toLowerCase();
        if (!key) return null;
        return liveTags().find((t) => t.id === key || t.name.toLowerCase() === key) || null;
    }

    function addTag(name, color) {
        const cleanName = stripNullChars(name || '').trim().slice(0, 24);
        if (!cleanName) return null;
        const id = makeTagId(cleanName);
        if (findTag(id) || findTag(cleanName)) return null;

        const previous = collection.get(id);
        const tag = makeTag({ id, name: cleanName, color: normalizeHex(color, nextColor()) }, Date.now());
        if (previous) tag.updatedAt = Math.max(tag.updatedAt, previous.updatedAt + 1);
        collection.insert(tag);
        collection.commit();
        return { ...tag };
    }

    function deleteTag(id) {
        const tag = collection.get((id || '').trim().toLowerCase());
        if (!tag || tag.deletedAt) return false;
        collection.touch(tag);
        tag.deletedAt = tag.updatedAt;
        collection.commit();
        return true;
    }

    function ensureTagExists(id) {
        const clean = (id || '').trim().toLowerCase().slice(0, 32);
        if (!clean || findTag(clean)) return false;
        const previous = collection.get(clean);
        const stamp = previous ? Math.max(Date.now(), previous.updatedAt + 1) : STAMP_GUESSED;
        const name = previous ? previous.name : clean.charAt(0).toUpperCase() + clean.slice(1);
        collection.insert(makeTag({ id: clean, name, color: previous ? previous.color : nextColor() }, stamp));
        collection.commit();
        return true;
    }

    return {
        storageKey: STORAGE_KEYS.TAGS,
        getTags: () => liveTags().map((t) => ({ ...t })),
        getUnsynced: () => collection.unsynced(isSyncable).map((t) => ({ ...t })),
        hasUnsyncedChanges: () => collection.unsynced(isSyncable).some((t) => t.updatedAt !== STAMP_GUESSED),
        addTag,
        deleteTag,
        ensureTagExists,
        getTagLabel: (id) => findTag(id)?.name ?? id,
        getTagColor: (id) => findTag(id)?.color ?? '',
        mergeRemote(list) {
            const changed = collection.mergeRemote(list);
            return { changed, saved: collection.commit() };
        },
        importTags(list) {
            for (const raw of list) {
                const tag = collection.clean({ ...raw, syncedAt: null });
                if (tag && !tag.deletedAt && !findTag(tag.id)) {
                    const previous = collection.get(tag.id);
                    if (previous) tag.updatedAt = Math.max(Date.now(), previous.updatedAt + 1);
                    collection.insert(tag);
                }
            }
            return collection.commit();
        },
        resetToDefaults: () => collection.reset(defaults()),
        refresh: collection.refresh,
    };
}
