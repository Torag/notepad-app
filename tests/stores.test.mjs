import test from 'node:test';
import assert from 'node:assert/strict';
import { contents, createBrowser, openTab, use } from './helpers.mjs';
import { STORAGE_KEYS } from '../js/storage.js';
import { localAssist } from '../js/local-assist.js';

const DAY = 24 * 60 * 60 * 1000;

test('two tabs keep each other\'s notes', () => {
    const browser = createBrowser();
    const a = openTab(browser);
    const b = openTab(browser);
    a.notes.createNote('A', 'from tab A');
    b.notes.createNote('B', 'from tab B');
    a.notes.save();
    assert.deepEqual(contents(openTab(browser).notes).filter(Boolean), ['from tab A', 'from tab B']);
    assert.equal(b.notes.refresh(), true);
    assert.equal(b.notes.refresh(), false, 'a change is reported once');
});

test('a note deleted for good in one tab is not brought back by another', () => {
    const browser = createBrowser();
    const a = openTab(browser);
    const note = a.notes.createNote('A', 'secret');
    const b = openTab(browser);
    a.notes.deleteNote(note.id);
    a.notes.purgeNote(note.id);
    b.notes.createNote('B', 'other');
    assert.ok(!openTab(browser).notes.getAllNotesRaw().some((n) => n.id === note.id));
});

test('signing out in one tab clears the other tab too', () => {
    const browser = createBrowser();
    const a = openTab(browser);
    a.notes.createNote('A', 'private');
    const b = openTab(browser);
    a.notes.resetToEmpty();
    b.notes.updateActiveContent('private, still typing');
    assert.deepEqual(contents(openTab(browser).notes), ['']);
    assert.deepEqual(contents(b.notes), ['']);
});

test('saving unchanged text does not make a note look newer', () => {
    const { notes } = openTab(createBrowser());
    const note = notes.createNote('A', 'text');
    const before = note.updatedAt;
    notes.updateActiveContent('text');
    notes.renameNote(note.id, 'A');
    assert.equal(notes.getActiveNote().updatedAt, before);
});

test('an edit always wins over the version it was made from, even with a clock running behind', () => {
    const { notes } = openTab(createBrowser());
    const future = Date.now() + DAY;
    notes.mergeRemoteNotes([{ id: 'x', title: 'X', content: 'old', createdAt: 1, updatedAt: future }]);
    notes.selectNote('x');
    notes.updateActiveContent('new');
    assert.ok(notes.getActiveNote().updatedAt > future);
});

test('old deletions kept by the server do not count as a change', () => {
    const { notes, todos } = openTab(createBrowser());
    const old = Date.now() - 40 * DAY;
    const tombstone = { id: 'x', title: 'X', content: '', text: 'X', createdAt: old, updatedAt: old, deletedAt: old };
    assert.equal(notes.mergeRemoteNotes([tombstone]).changed, false);
    assert.equal(todos.mergeRemoteTodos([tombstone]).changed, false);
});

test('an import that does not fit is refused, and the existing notes survive', () => {
    const browser = createBrowser({ quota: 5000 });
    const { notes } = openTab(browser);
    notes.createNote('Small', 'keep me');
    assert.equal(notes.createNote('Big', 'a'.repeat(6000), { requireSave: true }), null);
    assert.equal(notes.updateActiveContent('keep me too'), true);
    assert.ok(contents(openTab(browser).notes).includes('keep me too'));
});

test('null characters are removed', () => {
    const { notes } = openTab(createBrowser());
    assert.equal(notes.createNote('A', 'he\u0000llo').content, 'hello');
});

test('data saved by earlier versions still loads', () => {
    const browser = createBrowser();
    const set = (key, value) => browser.localStorage.setItem(key, JSON.stringify(value));
    const note = { id: 'n1', title: 'Old', content: 'body', pinned: true, tag: 'work', createdAt: 1, updatedAt: 2, deletedAt: null };
    set(STORAGE_KEYS.NOTES, { notes: [note, { ...note, id: 'n2' }], purgedIds: ['n2', 'gone'], activeId: 'n1' });
    set(STORAGE_KEYS.TODOS, [{ id: 't1', text: 'Task', completed: false, createdAt: 1, updatedAt: 2 }]);
    set(STORAGE_KEYS.TAGS, [{ id: 'work', name: 'Work', color: '#0066cc' }, { id: 'tag-abc', name: 'বাজার', color: '#112233' }]);
    set(STORAGE_KEYS.TEMPLATES, [{ id: 'tpl-1', name: 'Mine', content: 'Hi', builtin: false }]);
    const tab = openTab(browser);
    assert.deepEqual(tab.notes.getNotes().map((n) => n.id), ['n1']);
    assert.deepEqual(tab.notes.getPendingPurges().sort(), ['gone', 'n2']);
    assert.equal(tab.todos.getTodos()[0].text, 'Task');
    assert.deepEqual(tab.tags.getTags().map((t) => t.name), ['Work', 'বাজার']);
    assert.deepEqual(tab.tags.getUnsynced().map((t) => t.name), ['বাজার']);
    assert.equal(tab.templates.getCustomTemplates()[0].name, 'Mine');
});

test('Bangla tag names give a readable id', () => {
    const { tags } = openTab(createBrowser());
    assert.equal(tags.addTag('কাঁচা বাজার').id, 'কাঁচা-বাজার'.normalize('NFC'));
    assert.equal(tags.addTag('কাঁচা বাজার'), null, 'no duplicates');
    assert.equal(tags.deleteTag('কাঁচা-বাজার'.normalize('NFC')), true);
    assert.ok(tags.addTag('কাঁচা বাজার'), 'can be created again');
});

test('a backup can be imported twice, and brings back notes deleted for good', () => {
    const browser = createBrowser();
    const { notes } = openTab(browser);
    const note = notes.createNote('A', 'body');
    const backup = notes.getAllNotesRaw();
    notes.deleteNote(note.id);
    notes.purgeNote(note.id);
    assert.equal(notes.importNotes(backup).imported, 1);
    assert.equal(notes.importNotes(backup).imported, 0);
    assert.notEqual(notes.getNotes().find((n) => n.content === 'body').id, note.id);
    use(browser);
});

test('the built-in assistant picks the central sentences and real tasks', () => {
    const text =
        'Good morning. The weather was fine. The launch budget is too small for the launch campaign. ' +
        'I had tea. The campaign budget needs approval before launch. Someone laughed. The launch date is Friday.';
    const { result } = localAssist('summarize', text);
    assert.match(result, /budget is too small/);
    assert.doesNotMatch(result, /Good morning|tea/);
    assert.deepEqual(localAssist('extract-tasks', 'Notes\nNice day today\n- [x] done one\n- [ ] Call Rahim\nদুধ কিনতে হবে').todos, [
        'Call Rahim',
        'দুধ কিনতে হবে',
    ]);
});

test('tasks are found inside a paragraph', () => {
    assert.deepEqual(localAssist('extract-tasks', 'The trip is in May. We need to book the hotel. It was sunny. Call Rafi today.').todos, [
        'We need to book the hotel.',
        'Call Rafi today.',
    ]);
});

test('deleted tasks can be brought back, and win over the deleted copy when syncing', () => {
    const { todos } = openTab(createBrowser());
    const a = todos.addTodo({ text: 'A' });
    const b = todos.addTodo({ text: 'B' });
    todos.toggleTodo(b.id);
    todos.deleteTodo(a.id);
    todos.clearCompleted();
    const deletedAt = todos.getAllTodosRaw().find((t) => t.id === a.id).updatedAt;
    assert.equal(todos.getTodos().length, 0);
    assert.equal(todos.restoreTodos([a.id, b.id, 'missing']), 2);
    assert.equal(todos.restoreTodos([a.id]), 0);
    assert.equal(todos.getTodos('active')[0].text, 'A');
    assert.equal(todos.getTodos('done')[0].text, 'B');
    assert.ok(todos.getAllTodosRaw().find((t) => t.id === a.id).updatedAt > deletedAt);
});

test('undoing the deletion of the only note leaves no empty extra note', () => {
    const { notes } = openTab(createBrowser());
    assert.ok(notes.isUntouched());
    notes.updateActiveContent('text');
    const { id } = notes.getActiveNote();
    notes.deleteNote(id);
    assert.ok(notes.isUntouched());
    notes.restoreNote(id);
    assert.deepEqual(contents(notes), ['text']);
    assert.equal(notes.getActiveNote().id, id);
});
