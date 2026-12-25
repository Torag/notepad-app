import { STORAGE_KEYS, storageGetJSON, storageSetJSON } from './storage.js';

const DEFAULT_PREFS = Object.freeze({
    fontSize: 'md',
    mono: false,
    zen: false,
    narrow: false,
    customBg: '',
    customText: '',
});

export const EDITOR_COLOR_PRESETS = Object.freeze([
    { id: 'cmd-matrix', label: 'CMD Green', bg: '#050805', text: '#39ff7a' },
    { id: 'amber-crt', label: 'Amber CRT', bg: '#120d05', text: '#ffb000' },
    { id: 'cyber-cyan', label: 'Cyber Cyan', bg: '#090d16', text: '#38bdf8' },
    { id: 'midnight', label: 'Midnight', bg: '#0f172a', text: '#e2e8f0' },
    { id: 'dracula', label: 'Dracula', bg: '#282a36', text: '#f8f8f2' },
    { id: 'warm-paper', label: 'Warm Paper', bg: '#fdf6e3', text: '#3c3836' },
]);

function normalizeHexColor(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())
        ? value.trim().toLowerCase()
        : '';
}

/**
 * Manage editor preferences (font size, monospace font, focus/zen mode, line width, custom colors).
 */
export function createPrefsManager() {
    let prefs = { ...DEFAULT_PREFS };

    function load() {
        const saved = storageGetJSON(STORAGE_KEYS.PREFS, null);
        if (saved && typeof saved === 'object') {
            prefs = {
                fontSize: ['sm', 'md', 'lg'].includes(saved.fontSize) ? saved.fontSize : 'md',
                mono: Boolean(saved.mono),
                zen: Boolean(saved.zen),
                narrow: Boolean(saved.narrow),
                customBg: normalizeHexColor(saved.customBg),
                customText: normalizeHexColor(saved.customText),
            };
        }
        apply();
    }

    function apply() {
        const root = document.documentElement;
        root.setAttribute('data-editor-size', prefs.fontSize);
        root.setAttribute('data-editor-mono', String(prefs.mono));
        root.setAttribute('data-zen', String(prefs.zen));
        root.setAttribute('data-narrow', String(prefs.narrow));

        const hasCustom = Boolean(prefs.customBg || prefs.customText);
        root.setAttribute('data-custom-colors', String(hasCustom));
        if (prefs.customBg) {
            root.style.setProperty('--custom-editor-bg', prefs.customBg);
        } else {
            root.style.removeProperty('--custom-editor-bg');
        }
        if (prefs.customText) {
            root.style.setProperty('--custom-editor-text', prefs.customText);
        } else {
            root.style.removeProperty('--custom-editor-text');
        }
    }

    function update(patch) {
        const next = { ...prefs, ...patch };
        if (Object.prototype.hasOwnProperty.call(patch, 'customBg')) {
            next.customBg = normalizeHexColor(patch.customBg);
        }
        if (Object.prototype.hasOwnProperty.call(patch, 'customText')) {
            next.customText = normalizeHexColor(patch.customText);
        }
        prefs = next;
        apply();
        storageSetJSON(STORAGE_KEYS.PREFS, prefs);
        return prefs;
    }

    load();

    return {
        get: () => ({ ...prefs }),
        update,
    };
}

/**
 * Manage browser Web Speech API voice dictation into the editor.
 */
export function createVoiceDictation({ button, onTranscript, onStatus }) {
    const SpeechRec =
        typeof window !== 'undefined' &&
        (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec || !button) {
        if (button) button.hidden = true;
        return { isSupported: () => false, stop: () => {} };
    }

    button.hidden = false;
    let recognition = null;
    let listening = false;

    function stop() {
        if (recognition && listening) {
            recognition.stop();
            onStatus('Voice input stopped');
        }
        listening = false;
        button.setAttribute('aria-pressed', 'false');
    }

    button.addEventListener('click', () => {
        if (listening) {
            stop();
            return;
        }

        recognition = new SpeechRec();
        recognition.lang = navigator.language || 'en-US';
        recognition.interimResults = false;
        recognition.continuous = true;

        recognition.onstart = () => {
            listening = true;
            button.setAttribute('aria-pressed', 'true');
            onStatus('Listening...');
        };

        recognition.onresult = (event) => {
            let text = '';
            for (let i = event.resultIndex; i < event.results.length; i += 1) {
                if (event.results[i].isFinal) {
                    text += event.results[i][0].transcript;
                }
            }
            if (text.trim()) {
                onTranscript(text.trim());
            }
        };

        recognition.onerror = (event) => {
            listening = false;
            button.setAttribute('aria-pressed', 'false');
            onStatus(
                event.error === 'not-allowed' || event.error === 'audio-capture'
                    ? 'Microphone is blocked or missing'
                    : 'Voice input stopped'
            );
        };

        recognition.onend = () => {
            if (listening) onStatus('Voice input stopped');
            listening = false;
            button.setAttribute('aria-pressed', 'false');
        };

        try {
            recognition.start();
        } catch {
            stop();
        }
    });

    return {
        isSupported: () => true,
        stop,
    };
}
