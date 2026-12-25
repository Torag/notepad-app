import test from 'node:test';
import assert from 'node:assert/strict';
import { needsLightText, resolvePreviewColors } from '../js/preview-style.js';

test('without choices the preview uses WhatsApp colors for the theme', () => {
    assert.equal(resolvePreviewColors({}, false).bubble, '#d9fdd3');
    assert.equal(resolvePreviewColors({}, true).bubble, '#005c4b');
});

test('text stays readable on a custom bubble', () => {
    assert.equal(resolvePreviewColors({ bubble: '#101010' }, false).text, '#e9edef');
    assert.equal(resolvePreviewColors({ bubble: '#ffffff' }, true).text, '#111b21');
    assert.equal(needsLightText('#000000'), true);
});

test('bold, italic and strikethrough follow the text color until changed', () => {
    const colors = resolvePreviewColors({ text: '#123456', bold: '#ff0000' }, false);
    assert.deepEqual([colors.bold, colors.italic, colors.strike], ['#ff0000', '#123456', '#123456']);
});
