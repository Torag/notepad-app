import { parseWords } from './highlights.js';
import { STORAGE_KEYS, storageGetJSON, storageSetJSON } from './storage.js';

/** Colors a user can change. `light`/`dark` are WhatsApp's own; the matching CSS uses the same values. */
export const PREVIEW_COLORS = Object.freeze([
    { id: 'bold', label: 'Bold', light: '#111b21', dark: '#e9edef' },
    { id: 'italic', label: 'Italic', light: '#111b21', dark: '#e9edef' },
    { id: 'strike', label: 'Strikethrough', light: '#111b21', dark: '#e9edef' },
    { id: 'text', label: 'Text', light: '#111b21', dark: '#e9edef' },
    { id: 'link', label: 'Links', light: '#027eb5', dark: '#53bdeb' },
    { id: 'bubble', label: 'Bubble', light: '#d9fdd3', dark: '#005c4b' },
    { id: 'chat', label: 'Chat background', light: '#efeae2', dark: '#0b141a' },
]);

export const PREVIEW_PRESETS = Object.freeze([
    { label: 'Ocean', colors: { bubble: '#dbeafe', text: '#0f172a', bold: '#1d4ed8', italic: '#0f766e', strike: '#64748b', link: '#0369a1', chat: '#eef4fb' } },
    { label: 'Rose', colors: { bubble: '#ffe4e9', text: '#3f1020', bold: '#be123c', italic: '#86198f', strike: '#8f5a67', link: '#1d4ed8', chat: '#fdf2f4' } },
    { label: 'Sunset', colors: { bubble: '#fff1d6', text: '#3b2410', bold: '#b93808', italic: '#92400e', strike: '#85694e', link: '#0369a1', chat: '#f8e6d0' } },
    { label: 'Midnight', colors: { bubble: '#1e293b', text: '#e2e8f0', bold: '#fbbf24', italic: '#a5b4fc', strike: '#94a3b8', link: '#38bdf8', chat: '#0b1120' } },
    { label: 'Neon', colors: { bubble: '#10131a', text: '#e5e7eb', bold: '#39ff7a', italic: '#f0abfc', strike: '#9ca3af', link: '#22d3ee', chat: '#05070b' } },
]);

/** What the preview points out, with its default color. */
export const HIGHLIGHT_KINDS = Object.freeze([
    { id: 'marker', label: 'My highlights', color: '#ffe066' },
    { id: 'word', label: 'Words to spot', color: '#ffb3c7' },
    { id: 'number', label: 'Numbers & money', color: '#a7f3d0' },
    { id: 'date', label: 'Dates & times', color: '#bfdbfe' },
    { id: 'contact', label: 'Phones & emails', color: '#ddd0fe' },
]);

const SIZES = ['sm', 'md', 'lg', 'xl'];
const SIDES = ['sent', 'received'];

function cleanStyle(saved) {
    const source = saved && typeof saved === 'object' ? saved : {};
    const colors = {};
    for (const { id } of PREVIEW_COLORS) {
        const value = source.colors && source.colors[id];
        if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) colors[id] = value.toLowerCase();
    }
    const stored = source.highlights && typeof source.highlights === 'object' ? source.highlights : {};
    const highlights = { words: typeof stored.words === 'string' ? stored.words.slice(0, 1000) : '', kinds: {} };
    for (const { id, color } of HIGHLIGHT_KINDS) {
        const kind = (stored.kinds && stored.kinds[id]) || {};
        highlights.kinds[id] = {
            on: kind.on !== false,
            color: /^#[0-9a-f]{6}$/i.test(kind.color) ? kind.color.toLowerCase() : color,
        };
    }
    return {
        colors,
        highlights,
        size: SIZES.includes(source.size) ? source.size : 'md',
        side: SIDES.includes(source.side) ? source.side : 'sent',
    };
}

/** Whether light text reads better than dark text on this color (WCAG relative luminance). */
export function needsLightText(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.179;
}

/**
 * Work out every color for the preview. Colors the user did not choose follow the app theme,
 * or the chosen bubble color, so that the text always stays readable.
 */
export function resolvePreviewColors(chosen, isDarkTheme) {
    const onDark = chosen.bubble ? needsLightText(chosen.bubble) : isDarkTheme;
    const result = {};
    for (const { id, light, dark } of PREVIEW_COLORS) {
        const useDark = id === 'chat' || id === 'bubble' ? isDarkTheme : onDark;
        result[id] = chosen[id] || (useDark ? dark : light);
    }
    for (const id of ['bold', 'italic', 'strike']) {
        if (!chosen[id]) result[id] = result.text;
    }
    return result;
}

/**
 * Let the user style the WhatsApp preview. The choice is remembered on this device.
 * @param {object} params
 * @param {HTMLElement} params.preview element that contains the chat
 * @param {HTMLButtonElement} params.toggleBtn
 * @param {HTMLElement} params.panel
 * @param {HTMLButtonElement} params.highlightsBtn
 * @param {HTMLElement} params.highlightsPanel
 * @param {() => void} params.onHighlightsChange the message has to be drawn again
 */
export function createPreviewStyler({
    preview,
    toggleBtn,
    panel,
    highlightsBtn,
    highlightsPanel,
    onHighlightsChange,
}) {
    let style = cleanStyle(storageGetJSON(STORAGE_KEYS.PREVIEW_STYLE, null));

    const colorGrid = panel.querySelector('[data-preview-colors]');
    const presetRow = panel.querySelector('[data-preview-presets]');
    const sizeSelect = panel.querySelector('[data-preview-size]');
    const sideSelect = panel.querySelector('[data-preview-side]');
    const inputs = new Map();

    for (const { id, label } of PREVIEW_COLORS) {
        const field = document.createElement('label');
        field.className = 'color-picker-field';
        const name = document.createElement('span');
        name.textContent = label;
        const input = document.createElement('input');
        input.type = 'color';
        input.dataset.previewColor = id;
        input.addEventListener('input', () => update({ colors: { ...style.colors, [id]: input.value } }));
        field.append(name, input);
        colorGrid.appendChild(field);
        inputs.set(id, input);
    }

    function addPreset(label, colors, look) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-preset-chip';
        btn.textContent = label;
        btn.dataset.previewPreset = label;
        btn.style.backgroundColor = look.bubble;
        btn.style.color = look.bold;
        btn.addEventListener('click', () => update({ colors: { ...colors } }));
        presetRow.appendChild(btn);
        return { btn, colors };
    }

    const presets = [
        addPreset('WhatsApp', {}, { bubble: '#d9fdd3', bold: '#111b21' }),
        ...PREVIEW_PRESETS.map((p) => addPreset(p.label, p.colors, p.colors)),
    ];

    const kindList = highlightsPanel.querySelector('[data-highlight-kinds]');
    const wordsInput = highlightsPanel.querySelector('[data-highlight-words]');
    const kindControls = new Map();
    for (const { id, label } of HIGHLIGHT_KINDS) {
        const row = document.createElement('div');
        row.className = 'color-picker-field';
        const toggle = document.createElement('label');
        toggle.className = 'checkbox-label';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.highlightOn = id;
        const name = document.createElement('span');
        name.textContent = label;
        toggle.append(checkbox, name);
        const color = document.createElement('input');
        color.type = 'color';
        color.dataset.highlightColor = id;
        color.setAttribute('aria-label', `${label} color`);
        checkbox.addEventListener('change', () => updateKind(id, { on: checkbox.checked }));
        color.addEventListener('input', () => updateKind(id, { color: color.value }));
        row.append(toggle, color);
        kindList.appendChild(row);
        kindControls.set(id, { checkbox, color });
    }

    function updateHighlights(patch) {
        update({ highlights: { ...style.highlights, ...patch } });
        onHighlightsChange();
    }

    function updateKind(id, patch) {
        const { kinds } = style.highlights;
        updateHighlights({ kinds: { ...kinds, [id]: { ...kinds[id], ...patch } } });
    }

    function render() {
        const isDarkTheme = document.documentElement.getAttribute('data-theme') !== 'light';
        const colors = resolvePreviewColors(style.colors, isDarkTheme);
        for (const [id, value] of Object.entries(colors)) {
            preview.style.setProperty(`--wa-${id}`, value);
            inputs.get(id).value = value;
        }
        preview.dataset.dark = String(needsLightText(colors.bubble));
        preview.dataset.chatDark = String(needsLightText(colors.chat));
        preview.dataset.size = style.size;
        preview.dataset.side = style.side;
        sizeSelect.value = style.size;
        sideSelect.value = style.side;

        for (const [id, { on, color }] of Object.entries(style.highlights.kinds)) {
            preview.style.setProperty(`--hl-${id}`, on ? color : 'transparent');
            preview.style.setProperty(`--hl-${id}-text`, on ? (needsLightText(color) ? '#ffffff' : '#111b21') : 'inherit');
            kindControls.get(id).checkbox.checked = on;
            kindControls.get(id).color.value = color;
        }
        if (document.activeElement !== wordsInput) wordsInput.value = style.highlights.words;

        const chosen = Object.keys(style.colors);
        for (const { btn, colors: preset } of presets) {
            const active =
                chosen.length === Object.keys(preset).length && chosen.every((id) => preset[id] === style.colors[id]);
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        }
    }

    function update(patch) {
        style = cleanStyle({ ...style, ...patch });
        storageSetJSON(STORAGE_KEYS.PREVIEW_STYLE, style);
        render();
    }

    // One panel at a time, so that the message stays visible
    const panels = [
        [toggleBtn, panel],
        [highlightsBtn, highlightsPanel],
    ];
    for (const [btn, own] of panels) {
        btn.addEventListener('click', () => {
            const open = own.hidden;
            for (const [otherBtn, other] of panels) {
                other.hidden = !(open && other === own);
                otherBtn.setAttribute('aria-expanded', String(!other.hidden));
            }
        });
    }
    wordsInput.addEventListener('input', () => updateHighlights({ words: wordsInput.value }));
    highlightsPanel.querySelector('[data-highlight-reset]').addEventListener('click', () => {
        updateHighlights({ words: '', kinds: {} });
    });
    sizeSelect.addEventListener('change', () => update({ size: sizeSelect.value }));
    sideSelect.addEventListener('change', () => update({ side: sideSelect.value }));
    panel.querySelector('[data-preview-reset]').addEventListener('click', () => {
        update({ colors: {}, size: 'md', side: 'sent' });
    });

    render();
    return {
        render,
        getHighlights() {
            const { words, kinds } = style.highlights;
            return {
                words: kinds.word.on ? parseWords(words) : [],
                number: kinds.number.on,
                date: kinds.date.on,
                contact: kinds.contact.on,
                marker: kinds.marker.on,
            };
        },
    };
}
