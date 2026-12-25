import test from 'node:test';
import assert from 'node:assert/strict';
import {
    RICH_DOC_PREFIX,
    contentToEditorHtml,
    editorHtmlToStoredContent,
    richToPlainText,
    richToWhatsApp,
    richToWordDocHtml,
    sanitizePastedHtml,
    sanitizeRichHtml,
    whatsAppToRichHtml,
} from '../js/rich-format.js';
import { getNotePreview } from '../js/text-utils.js';

test('sanitizeRichHtml strips scripts, handlers, and unsafe URLs while keeping Word/Docs styles', () => {
    const dirty =
        '<h1 style="text-align: center; background-image: url(https://evil.test/x)">Title</h1>' +
        '<p><strong onclick="alert(1)">Bold</strong> <u>Under</u> ' +
        '<span style="color: #dc2626; background-color: #fef08a; font-size: 22px">Styled</span> ' +
        '<a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a></p>' +
        '<script>alert(1)</script>';
    const clean = sanitizeRichHtml(dirty);
    assert.doesNotMatch(clean, /<script/i);
    assert.doesNotMatch(clean, /onclick/i);
    assert.doesNotMatch(clean, /javascript:/i);
    assert.doesNotMatch(clean, /url\(/i);
    assert.match(clean, /<h1 style="text-align: center">Title<\/h1>/);
    assert.match(clean, /<strong>Bold<\/strong>/);
    assert.match(clean, /<u>Under<\/u>/);
    assert.match(clean, /color: #dc2626; background-color: #fef08a; font-size: 22px/);
    assert.match(clean, /<a>bad<\/a>/);
    assert.match(clean, /<a href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer">good<\/a>/);
});

test('plain text stays plain while formatted HTML stores with rich prefix', () => {
    assert.equal(editorHtmlToStoredContent('<p>Hello world</p><p>Line two</p>'), 'Hello world\nLine two');
    const stored = editorHtmlToStoredContent('<h2>Agenda</h2><p><b>Item</b> one</p>');
    assert.ok(stored.startsWith(RICH_DOC_PREFIX));
    assert.equal(richToPlainText(stored), 'Agenda\nItem one');
    assert.equal(getNotePreview(stored), 'Agenda Item one');
    assert.equal(contentToEditorHtml('Plain & simple'), '<p>Plain &amp; simple</p>');
});

test('richToWhatsApp converts Word/Docs formatting into WhatsApp syntax', () => {
    const stored = `${RICH_DOC_PREFIX}<h1>Meeting</h1><p><strong>Urgent</strong> and <em>clear</em> or <s>old</s></p><ul><li>First</li><li>Second</li></ul><blockquote>Quote line</blockquote>`;
    const wa = richToWhatsApp(stored);
    assert.match(wa, /\*Meeting\*/);
    assert.match(wa, /\*Urgent\* and _clear_ or ~old~/);
    assert.match(wa, /- First\n- Second/);
    assert.match(wa, /> Quote line/);
});

test('richToWordDocHtml escapes title and embeds sanitized body', () => {
    const doc = richToWordDocHtml('Q4 <Plan>', `${RICH_DOC_PREFIX}<p><b>Goal</b><script>bad()</script></p>`);
    assert.match(doc, /<title>Q4 &lt;Plan&gt;<\/title>/);
    assert.match(doc, /<p><b>Goal<\/b><\/p>/);
    assert.doesNotMatch(doc, /<script/);
});

test('whatsAppToRichHtml converts WhatsApp syntax safely into rich HTML', () => {
    const html = whatsAppToRichHtml('*Bold* _Italic_ ~Strike~ `code`\n- Bullet\n1. Num\n> Quote');
    assert.match(html, /<strong>Bold<\/strong>/);
    assert.match(html, /<em>Italic<\/em>/);
    assert.match(html, /<s>Strike<\/s>/);
    assert.match(html, /<code>code<\/code>/);
    assert.match(html, /<ul><li>Bullet<\/li><\/ul>/);
    assert.match(html, /<ol><li>Num<\/li><\/ol>/);
    assert.match(html, /<blockquote><p>Quote<\/p><\/blockquote>/);
});

const rich = (html) => RICH_DOC_PREFIX + html;

test('leftover angle brackets can never become a tag', () => {
    for (const html of [
        '<<x>img src=q onerror=alert(1)>',
        '<<!x>img src=q onerror=alert(1)>',
        '<img src=q onerror=alert(1) ',
        '<scr<script></script>ipt>alert(1)</script>',
        '<p title="<img src=q onerror=alert(1)>">x</p>',
    ]) {
        const clean = sanitizeRichHtml(html);
        assert.doesNotMatch(clean, /<(?!\/?p>)/, html);
        assert.equal(sanitizeRichHtml(clean), clean);
    }
    assert.equal(sanitizeRichHtml('<![if !supportLists]>a<![endif]><p>1 &lt; 2</p>'), 'a<p>1 &lt; 2</p>');
});

test('cleaning crafted text stays fast', () => {
    const fill = (part) => part.repeat(Math.ceil(300_000 / part.length));
    for (const html of [
        fill('<script '),
        fill('<script>'),
        fill('<script><style><title><iframe><object><embed><svg><math>'),
        fill('<!--'),
        `<${fill('a')}`,
        fill('<'),
    ]) {
        const start = performance.now();
        sanitizeRichHtml(html);
        // About 0.1 s; a search that starts over for every tag takes many times longer
        assert.ok(performance.now() - start < 2000, html.slice(0, 20));
    }
});

test('text around an unclosed tag or comment is kept', () => {
    assert.equal(sanitizeRichHtml('a<script>b'), 'ab');
    assert.equal(sanitizeRichHtml('a<script>b<style>c</style>d'), 'abd');
    assert.equal(sanitizeRichHtml('a<!-- b -->c<!-- d'), 'ac&lt;!-- d');
    assert.equal(sanitizeRichHtml('a<SCRIPT>b</script>c<script>d</Script >e'), 'acde');
    assert.equal(sanitizeRichHtml('<title>x<b>y</b></title><b>z</b>'), '<b>z</b>');
});

test('opening and saving a plain note never changes its lines', () => {
    for (const text of ['a', 'a\nb', 'a\n\nb', 'a\n\n\n\nb', '\na', 'a\n', 'a\n\n', '  a  b', 'size = 5 <b> & &lt;']) {
        assert.equal(editorHtmlToStoredContent(contentToEditorHtml(text)), text);
    }
    assert.equal(editorHtmlToStoredContent('<p><br></p>'), '');
    assert.equal(richToPlainText(rich('a<div>b</div><blockquote><p>c</p><p>d</p></blockquote>')), 'a\nb\nc\nd');
});

test('pasted HTML source line breaks are only spaces', () => {
    assert.equal(sanitizePastedHtml('<p>one\r\n two</p>\r\n\r\n<p><b>x</b>\n<i>y</i></p>'), '<p>one two</p><p><b>x</b> <i>y</i></p>');
    assert.equal(sanitizePastedHtml('<pre>a\n b</pre>'), '<pre>a\n b</pre>');
});

test('formatting written as styles reaches WhatsApp', () => {
    const wa = (html) => richToWhatsApp(rich(html));
    assert.equal(wa('<p><span style="font-weight: bold;">hi</span></p>'), '*hi*');
    assert.equal(wa('<p><span style="font-style: italic; text-decoration-line: line-through">hi</span></p>'), '_~hi~_');
    assert.equal(wa('<p><b>a </b>b <span style="background-color: transparent">c</span></p>'), '*a* b c');
    assert.equal(wa('<b style="font-weight: normal"><p>a</p><p>b</p></b>'), 'a\nb');
    assert.equal(wa('<p><b>&lt;x&gt; &amp;lt;</b></p>'), '*<x> &lt;*');
    assert.equal(wa('<p><a href="https://a.b/?x=1&amp;y=2">site</a></p>'), 'site (https://a.b/?x=1&y=2)');
    assert.equal(wa('<ul><li>a<ol><li>b</li><li>c</li></ol></li><li>d</li></ul>'), '- a\n  1. b\n  2. c\n- d');
});

test('switching between WhatsApp and Document mode keeps every line', () => {
    const text = '*Title*\n\n> q1\n> *q2*\n\nplain _i_ and ==mark==\nnext\n- a\n- b\n3. c\n4. d\n```\nx < 1\n\n  y\n```\nend';
    assert.equal(richToWhatsApp(rich(whatsAppToRichHtml(text))), text);
});

test('an indented paragraph stays indented and does not become a quote', () => {
    const indented = '<blockquote style="margin: 0 0 0 40px; border: none; padding: 0px;"><p>a</p></blockquote>';
    const stored = editorHtmlToStoredContent(indented);
    assert.match(contentToEditorHtml(stored), /margin: 0 0 0 40px/);
    assert.equal(editorHtmlToStoredContent(contentToEditorHtml(stored)), stored);
    assert.equal(richToWhatsApp(stored), 'a');
    assert.equal(richToWhatsApp(rich('<blockquote><p>a</p></blockquote>')), '> a');
});

test('a list made inside a paragraph is stored without empty lines around it', () => {
    assert.equal(editorHtmlToStoredContent('<p>x</p><p><ul><li>a</li></ul></p>'), rich('<p>x</p><ul><li>a</li></ul>'));
});
