import { STORAGE_KEYS, storageGetJSON, storageSetJSON } from './storage.js';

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

export function createTemplatesStore() {
    let custom = [];

    function load() {
        const saved = storageGetJSON(STORAGE_KEYS.TEMPLATES, null);
        if (Array.isArray(saved)) {
            custom = saved.filter(
                (t) => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.content === 'string'
            );
        }
    }

    function save() {
        storageSetJSON(STORAGE_KEYS.TEMPLATES, custom);
    }

    function getTemplates() {
        return [...BUILTIN_TEMPLATES, ...custom];
    }

    function addTemplate(name, content) {
        const cleanName = (name || '').trim().slice(0, 60);
        if (!cleanName || !content) return null;
        const tpl = {
            id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: cleanName,
            content,
            builtin: false,
        };
        custom.unshift(tpl);
        save();
        return tpl;
    }

    function deleteTemplate(id) {
        const prevLen = custom.length;
        custom = custom.filter((t) => t.id !== id);
        if (custom.length !== prevLen) {
            save();
            return true;
        }
        return false;
    }

    load();
    return { getTemplates, addTemplate, deleteTemplate };
}
