import test from 'node:test';
import assert from 'node:assert/strict';
import { contents, createDevice, createBrowser, openTab, startServer } from './helpers.mjs';

async function withServer(t) {
    const server = await startServer();
    t.after(() => server.close());
    return server;
}

test('notes, tasks, tags and templates reach a second device', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    const tag = a.tags.addTag('বাজার', '#123456');
    a.notes.createNote('List', 'milk', { tag: tag.id });
    a.todos.addTodo({ text: 'Buy milk' });
    a.templates.addTemplate('Mine', 'Hello');
    a.tags.deleteTag('urgent');
    assert.equal((await a.run()).ok, true);

    const b = await createDevice(server, 'u1');
    assert.deepEqual(contents(b.notes), ['milk']);
    assert.equal(b.todos.getTodos()[0].text, 'Buy milk');
    assert.equal(b.tags.getTagLabel(tag.id), 'বাজার');
    assert.equal(b.tags.getTagColor(tag.id), '#123456');
    assert.equal(b.tags.getTagLabel('urgent'), 'urgent', 'deleted tag is gone');
    assert.equal(b.templates.getCustomTemplates()[0].content, 'Hello');

    const other = await createDevice(server, 'u2');
    assert.deepEqual(contents(other.notes), [''], 'another user sees nothing');
});

test('an older copy does not overwrite a newer edit', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'v1');
    await a.run();
    const b = await createDevice(server, 'u1');
    b.notes.updateActiveContent('v2');
    await b.run();
    a.wake();
    a.notes.updateActiveContent('v1'); // what switching notes does
    await a.run();
    assert.deepEqual(contents(a.notes), ['v2']);
});

test('only changed notes are uploaded, and nothing changes when idle', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'v1');
    await a.run();
    a.requests.length = 0;
    a.updates = 0;
    await a.run();
    assert.deepEqual(a.requests.map((r) => (r.body.notes || r.body.todos || r.body.items).length), [0, 0, 0]);
    assert.equal(a.updates, 0);
});

test('a library far above 2 MB syncs in batches', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    for (let i = 0; i < 6; i += 1) a.notes.createNote(`N${i}`, 'অ'.repeat(400_000));
    assert.deepEqual((await a.run()).ok, true);
    const { rows } = await server.db.query('SELECT count(*)::int AS n FROM notes');
    assert.equal(rows[0].n, 6);
    assert.ok(a.requests.filter((r) => r.url === '/api/notes/sync').length > 3);
    assert.equal(a.notes.hasUnsyncedChanges(), false);
});

test('text typed while a sync is running is kept and uploaded next', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'one');
    a.beforeMerge = () => a.notes.updateActiveContent('one two');
    await a.run();
    assert.deepEqual(contents(a.notes), ['one two']);
    assert.equal(a.notes.hasUnsyncedChanges(), true);
    await a.run();
    assert.equal(a.notes.hasUnsyncedChanges(), false);
});

test('a note deleted for good stays deleted when another device still has it', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    const note = a.notes.createNote('N', 'gone');
    await a.run();
    const b = await createDevice(server, 'u1');
    a.wake();
    a.notes.deleteNote(note.id);
    a.notes.purgeNote(note.id);
    await a.run();
    b.wake();
    b.notes.updateActiveContent('gone, edited on B');
    await b.run();
    await a.run();
    assert.deepEqual(contents(a.notes), ['']);
    assert.deepEqual(contents(b.notes), ['']);
});

test('signing out uploads pending work first', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'last minute');
    assert.equal(await a.sync.signOut(), true);
    assert.deepEqual(a.askedToDiscard, []);
    assert.deepEqual(contents(a.notes), ['']);
    assert.deepEqual(contents((await createDevice(server, 'u1')).notes), ['last minute']);
});

test('signing out offline asks first, and saying no keeps everything', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'offline work');
    a.templates.addTemplate('Mine', 'x');
    a.offline = true;
    a.allowDiscard = false;
    assert.equal(await a.sync.signOut(), false);
    assert.deepEqual(a.askedToDiscard, ['sign-out']);
    assert.deepEqual(contents(a.notes).filter(Boolean), ['offline work']);
    assert.ok(a.sync.getUser(), 'still signed in');

    a.allowDiscard = true;
    assert.equal(await a.sync.signOut(), true);
    assert.deepEqual(contents(a.notes), ['']);
    assert.equal(a.templates.getCustomTemplates().length, 0, 'templates are not left for the next user');
});

test('an app opened offline syncs once the connection is back', async (t) => {
    const server = await withServer(t);
    const browser = createBrowser();
    await createDevice(server, 'u1', { browser });

    const a = await createDevice(server, 'u1', { browser, signIn: false });
    a.offline = true;
    await a.sync.restoreSession();
    assert.equal(a.status.state, 'offline');
    assert.doesNotMatch(a.status.message, /fetch/i, 'no technical text');
    a.notes.createNote('N', 'written offline');
    assert.equal(a.sync.needsSessionCheck(), true);

    a.offline = false;
    await a.sync.restoreSession();
    assert.equal(a.status.state, 'synced');
    assert.equal(a.sync.needsSessionCheck(), false);
    assert.deepEqual(contents((await createDevice(server, 'u1')).notes), ['written offline']);
});

test('losing the connection is not shown as an error', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.offline = true;
    a.notes.createNote('N', 'x');
    assert.equal((await a.run()).ok, false);
    assert.equal(a.status.state, 'offline');
    await assert.rejects(a.sync.shareNote({ noteId: 'n', title: 'T', content: 'c' }), /No connection/);

    const visitor = await createDevice(server, null, { signIn: false });
    visitor.offline = true;
    await visitor.sync.restoreSession();
    assert.equal(visitor.status.state, 'signed-out', 'nothing to sync without an account');
    assert.equal(visitor.sync.needsSessionCheck(), false);
});

test('another account signing in does not silently wipe unsynced work', async (t) => {
    const server = await withServer(t);
    const browser = createBrowser();
    const a = await createDevice(server, 'u1', { browser });
    a.notes.createNote('N', 'belongs to u1');
    const b = await createDevice(server, 'u2', { browser, signIn: false });
    b.allowDiscard = false;
    await b.sync.restoreSession();
    assert.deepEqual(b.askedToDiscard, ['user-switch']);
    assert.equal(b.sync.getUser(), null);
    assert.ok(contents(openTab(browser).notes).includes('belongs to u1'));
    const { rows } = await server.db.query("SELECT 1 FROM notes WHERE user_id = 'u2'");
    assert.equal(rows.length, 0, 'nothing went to the wrong account');
});

test('a reply that arrives after the account changed is ignored', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('N', 'private');
    a.onRequest = async (url) => {
        if (url === '/api/notes/sync') a.browser.localStorage.removeItem('notepad.neonUserId.v1');
    };
    assert.equal((await a.run()).ok, false);
});

test('a note that the host refuses as too long is named', async (t) => {
    const server = await withServer(t);
    const a = await createDevice(server, 'u1');
    a.notes.createNote('Whole book', 'x'.repeat(800_000));
    // Vercel refuses requests above 4.5 MB before they reach the server, with a plain-text reply
    a.onRequest = (url) => url === '/api/notes/sync' && new Response('Request Entity Too Large', { status: 413 });
    assert.match((await a.run()).error, /“Whole book” is too long to sync/);
    assert.equal(a.status.state, 'error');
});

test('one unusual note does not block the others', async (t) => {
    const server = await withServer(t);
    const res = await server.post('/api/notes/sync', {
        notes: [
            { id: 'a', title: 'A', content: 'x\u0000y', createdAt: 1, updatedAt: 1e300 },
            { id: 'b', title: 'B', content: 'fine', createdAt: 1, updatedAt: 2 },
            null,
        ],
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.notes.map((n) => n.content).sort(), ['fine', 'xy']);
});
