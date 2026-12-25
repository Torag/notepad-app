import test from 'node:test';
import assert from 'node:assert/strict';
import { applyWhatsAppFormat, getActiveWhatsAppFormats } from '../js/whatsapp-format.js';

/** Formats at the position marked with | (or between two of them). */
function formatsAt(marked) {
    const start = marked.indexOf('|');
    const end = marked.lastIndexOf('|');
    const text = marked.replaceAll('|', '');
    return [...getActiveWhatsAppFormats(text, start, end === start ? start : end - 1)].sort();
}

test('the toolbar shows the formats around the cursor', () => {
    assert.deepEqual(formatsAt('a *bo|ld* b'), ['bold']);
    assert.deepEqual(formatsAt('a *bold* |b'), []);
    assert.deepEqual(formatsAt('*bold _bo|th_*'), ['bold', 'italic']);
    assert.deepEqual(formatsAt('- ~go|ne~'), ['bullet', 'strike']);
    assert.deepEqual(formatsAt('> `co|de *x*`'), ['mono', 'quote']);
    assert.deepEqual(formatsAt('1. ==ma|rk=='), ['highlight', 'numbered']);
    assert.deepEqual(formatsAt('|'), []);
    assert.deepEqual(formatsAt('2 * 3 |* 4'), []);
});

test('a selection shows a format only when all of it has that format', () => {
    assert.deepEqual(formatsAt('|*bold*| b'), ['bold']);
    assert.deepEqual(formatsAt('*|bold|* b'), ['bold']);
    assert.deepEqual(formatsAt('|*bold* b|'), []);
    assert.deepEqual(formatsAt('|- one\n- two|\nthree'), ['bullet']);
    assert.deepEqual(formatsAt('|- one\nthree|'), []);
    assert.deepEqual(formatsAt('```\nco|de\n```\n'), ['mono']);
    assert.deepEqual(formatsAt('```\ncode\n```\nplain|'), []);
});

test('a format that was just applied is shown as active', () => {
    for (const format of ['bold', 'italic', 'strike', 'mono', 'highlight', 'bullet', 'numbered', 'quote']) {
        const r = applyWhatsAppFormat('one two', 0, 7, format);
        assert.ok(getActiveWhatsAppFormats(r.text, r.selectionStart, r.selectionEnd).has(format), format);
    }
});
