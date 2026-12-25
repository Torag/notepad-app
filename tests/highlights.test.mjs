import test from 'node:test';
import assert from 'node:assert/strict';
import { findHighlights, parseWords, stripHighlightMarkers } from '../js/highlights.js';
import { applyWhatsAppFormat } from '../js/whatsapp-format.js';

const ALL = { number: true, date: true, contact: true };
const spot = (text, options = ALL) =>
    findHighlights(text, options).map(({ start, end, kind }) => `${kind}:${text.slice(start, end)}`);

test('finds money, dates, times and contacts', () => {
    assert.deepEqual(spot('Pay Tk 1,500 or 20% by 25 December 2026 at 5:30 pm'), [
        'number:Tk 1,500',
        'number:20%',
        'date:25 December 2026',
        'date:5:30 pm',
    ]);
    assert.deepEqual(spot('Call +880 1712-345678 or a.b@mail.com on 2026-12-25 10:30'), [
        'contact:+880 1712-345678',
        'contact:a.b@mail.com',
        'date:2026-12-25',
        'date:10:30',
    ]);
});

test('works in Bangla', () => {
    assert.deepEqual(spot('আগামীকাল ৫০০ টাকা দিতে হবে, ফোন ০১৭১২৩৪৫৬৭৮'), [
        'date:আগামীকাল',
        'number:৫০০ টাকা',
        'contact:০১৭১২৩৪৫৬৭৮',
    ]);
});

test('ordinary words and codes are left alone', () => {
    assert.deepEqual(spot('You may use CODE10 in the march'), []);
    assert.deepEqual(spot('5 May', { number: false, date: false, contact: false }), []);
});

test('own words come first, longest phrase wins, and symbols are safe', () => {
    const words = parseWords(' due, due date , due,, c++ ');
    assert.deepEqual(words, ['due', 'due date', 'c++']);
    assert.deepEqual(spot('Due date for C++ is due', { words }), ['word:Due date', 'word:C++', 'word:due']);
});

test('highlight signs are removed for WhatsApp, but not inside code', () => {
    assert.equal(stripHighlightMarkers('a ==b *c*== d `x==y==z` 1 == 2 == 3'), 'a b *c* d `x==y==z` 1 == 2 == 3');
    assert.equal(stripHighlightMarkers('```\n==a==\n```'), '```\n==a==\n```');
});

test('the marker button adds and removes the signs', () => {
    const on = applyWhatsAppFormat('one two', 4, 7, 'highlight');
    assert.equal(on.text, 'one ==two==');
    assert.equal(applyWhatsAppFormat(on.text, on.selectionStart, on.selectionEnd, 'highlight').text, 'one two');
});
