import { STORAGE_KEYS, storageGetJSON, storageSetJSON } from './storage.js';

const DEFAULT_TAGS = [
    { id: 'work', name: 'Work', color: '#0066cc' },
    { id: 'personal', name: 'Personal', color: '#16a34a' },
    { id: 'idea', name: 'Idea', color: '#d97706' },
    { id: 'urgent', name: 'Urgent', color: '#d92d20' },
];

const FALLBACK_COLORS = ['#0066cc', '#16a34a', '#d97706', '#d92d20', '#7c3aed', '#0891b2', '#db2777'];

function normalizeHex(color, fallback = '#3b82f6') {
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())
        ? color.trim().toLowerCase()
        : fallback;
}

function makeTagId(name) {
    const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);
    return slug || `tag-${Date.now().toString(36)}`;
}

/**
 * Create a localStorage-backed tag store supporting custom tag creation and deletion.
 */
export function createTagsStore() {
    let tags = [];

    function load() {
        const saved = storageGetJSON(STORAGE_KEYS.TAGS, null);
        if (Array.isArray(saved)) {
            tags = saved
                .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
                .map((t, idx) => ({
                    id: t.id.trim().toLowerCase().slice(0, 32),
                    name: t.name.trim().slice(0, 24),
                    color: normalizeHex(t.color, FALLBACK_COLORS[idx % FALLBACK_COLORS.length]),
                }))
                .filter((t) => t.id && t.name);
            return;
        }
        tags = DEFAULT_TAGS.map((t) => ({ ...t }));
    }

    function save() {
        return storageSetJSON(STORAGE_KEYS.TAGS, tags);
    }

    function getTags() {
        return tags.map((t) => ({ ...t }));
    }

    function findTag(idOrName) {
        const key = (idOrName || '').trim().toLowerCase();
        if (!key) return null;
        return tags.find((t) => t.id === key || t.name.toLowerCase() === key) || null;
    }

    function addTag(name, color) {
        const cleanName = (name || '').trim().slice(0, 24);
        if (!cleanName) return null;

        const baseId = makeTagId(cleanName);
        if (tags.some((t) => t.id === baseId || t.name.toLowerCase() === cleanName.toLowerCase())) {
            return null;
        }

        const next = {
            id: baseId,
            name: cleanName,
            color: normalizeHex(color, FALLBACK_COLORS[tags.length % FALLBACK_COLORS.length]),
        };
        tags.push(next);
        save();
        return { ...next };
    }

    function deleteTag(id) {
        const targetId = (id || '').trim().toLowerCase();
        const prevLen = tags.length;
        tags = tags.filter((t) => t.id !== targetId);
        if (tags.length !== prevLen) {
            save();
            return true;
        }
        return false;
    }

    function ensureTagExists(id) {
        const clean = (id || '').trim().toLowerCase().slice(0, 32);
        if (!clean || findTag(clean)) return false;
        const label = clean.charAt(0).toUpperCase() + clean.slice(1);
        tags.push({
            id: clean,
            name: label.slice(0, 24),
            color: FALLBACK_COLORS[tags.length % FALLBACK_COLORS.length],
        });
        save();
        return true;
    }

    function getTagLabel(id) {
        const match = findTag(id);
        return match ? match.name : id;
    }

    function getTagColor(id) {
        const match = findTag(id);
        return match ? match.color : '';
    }

    load();

    return {
        getTags,
        addTag,
        deleteTag,
        ensureTagExists,
        getTagLabel,
        getTagColor,
    };
}
