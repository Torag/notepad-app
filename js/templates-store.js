import { STORAGE_KEYS } from './storage.js';
import { createCollection, generateId, stripNullChars } from './collection-store.js';

const BUILTIN_TEMPLATES = [
    {
        id: 'tpl-meeting',
        name: 'Meeting Follow-up',
        content: '*Meeting Summary*\nDate: \n\n*Key Points:*\n- \n- \n\n*Action Items:*\n1. \n2. ',
        builtin: true,
    },
    {
        id: 'tpl-announce',
        name: 'WhatsApp Announcement',
        content: '*Important Update*\n\nHi everyone,\n\n> Quick summary here\n\n- Detail 1\n- Detail 2\n\nThanks!',
        builtin: true,
    },
    {
        id: 'tpl-daily',
        name: 'Daily Plan',
        content: '*Today\'s Priorities*\n1. \n2. \n3. \n\n*Notes:*\n- ',
        builtin: true,
    },
];

function normalizeTemplate(item) {
    if (typeof item.name !== 'string' || typeof item.content !== 'string') return null;
    const name = stripNullChars(item.name).trim().slice(0, 60);
    const content = stripNullChars(item.content);
    return name && content ? { id: item.id, name, content, builtin: false } : null;
}

/**
 * Create a template store: the built-in templates plus the user's own, which are synced.
 */
export function createTemplatesStore() {
    const collection = createCollection({ key: STORAGE_KEYS.TEMPLATES, normalize: normalizeTemplate });
    collection.load();

    function customTemplates() {
        return collection
            .all()
            .filter((t) => !t.deletedAt)
            .sort((a, b) => b.createdAt - a.createdAt);
    }

    function addTemplate(name, content) {
        const now = Date.now();
        const tpl = collection.clean({
            id: `tpl-${generateId('custom')}`,
            name: name || '',
            content: content || '',
            createdAt: now,
            updatedAt: now,
        });
        if (!tpl) return null;
        collection.insert(tpl);
        if (!collection.commit()) {
            collection.remove(tpl.id);
            return null;
        }
        return tpl;
    }

    function deleteTemplate(id) {
        const tpl = collection.get(id);
        if (!tpl || tpl.deletedAt) return false;
        collection.touch(tpl);
        tpl.deletedAt = tpl.updatedAt;
        collection.commit();
        return true;
    }

    return {
        storageKey: STORAGE_KEYS.TEMPLATES,
        getTemplates: () => [...BUILTIN_TEMPLATES, ...customTemplates()],
        getCustomTemplates: () => customTemplates().map((t) => ({ ...t })),
        getUnsynced: () => collection.unsynced().map((t) => ({ ...t })),
        hasUnsyncedChanges: () => collection.unsynced().length > 0,
        addTemplate,
        deleteTemplate,
        mergeRemote(list) {
            const changed = collection.mergeRemote(list);
            return { changed, saved: collection.commit() };
        },
        importTemplates(list) {
            for (const raw of list) {
                const tpl = collection.clean({ ...raw, syncedAt: null });
                const local = tpl && collection.get(tpl.id);
                if (!tpl || tpl.deletedAt || (local && !local.deletedAt)) continue;
                if (local) tpl.updatedAt = Math.max(Date.now(), local.updatedAt + 1);
                collection.insert(tpl);
            }
            return collection.commit();
        },
        resetToEmpty: () => collection.reset(),
        refresh: collection.refresh,
    };
}
