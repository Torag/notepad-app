import { createAuthClient } from '@neon/auth';
import { localAssist } from './local-assist.js';
import { MAX_SHARED_CHARS } from './rich-format.js';
import { STORAGE_KEYS, storageGet, storageGetJSON, storageRemove, storageSet, storageSetJSON } from './storage.js';

function isValidHttpUrl(value) {
    if (!value) return false;
    try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

// Upload in slices so that a large library never exceeds the server's request limit
const MAX_BATCH_CHARS = 700_000;
// The server refuses more; longer text is handled by the same rules on this device
const MAX_ASSIST_CHARS = 100_000;

/** A request that got no answer. Chrome, Firefox and Safari each word it differently. */
function isConnectionProblem(err) {
    return /failed to fetch|networkerror|load failed|(?:internet|network) connection/i.test(err?.message || '');
}

/** Wrap an action the user starts, so that a missing connection is reported in plain words. */
const plainErrors = (action) => async (...args) => {
    try {
        return await action(...args);
    } catch (err) {
        throw isConnectionProblem(err) ? new Error('No connection. Check your internet and try again.') : err;
    }
};

function splitIntoBatches(list) {
    const batches = [[]];
    let size = 0;
    for (const item of list) {
        const itemSize = JSON.stringify(item).length;
        if (size > 0 && size + itemSize > MAX_BATCH_CHARS) {
            batches.push([]);
            size = 0;
        }
        batches[batches.length - 1].push(item);
        size += itemSize;
    }
    return batches;
}

class SyncCancelled extends Error {}

function isValidAvatarUrl(value) {
    if (!value) return false;
    if (value.startsWith('/api/avatars/') || value.startsWith('/assets/avatars/')) return true;
    return isValidHttpUrl(value);
}

/**
 * Create a multi-user Neon Auth + Postgres backend sync manager.
 * @param {object} params
 * @param {ReturnType<import('./notes-store.js').createNotesStore>} params.store
 * @param {ReturnType<import('./todos-store.js').createTodosStore>} params.todosStore
 * @param {ReturnType<import('./tags-store.js').createTagsStore>} params.tagsStore
 * @param {ReturnType<import('./templates-store.js').createTemplatesStore>} params.templatesStore
 * @param {() => void} params.onNotesUpdated
 * @param {() => void} [params.onTodosUpdated]
 * @param {() => void} [params.onLibraryUpdated] tags or templates changed
 * @param {() => void} [params.beforeMerge] save whatever is still only in the editor
 * @param {(reason: 'sign-out'|'user-switch') => boolean} [params.confirmDiscard]
 *   called when unsynced changes are about to be removed from this device
 * @param {(status: { state: string, message: string, user?: object|null, lastSyncAt?: number|null }) => void} params.onStatusChange
 * @param {(url: string) => object} [params.createClient]
 */
export function createNeonSyncManager({
    store,
    todosStore,
    tagsStore,
    templatesStore,
    onNotesUpdated,
    onTodosUpdated = () => {},
    onLibraryUpdated = () => {},
    beforeMerge = () => {},
    confirmDiscard = () => true,
    onStatusChange,
    createClient = createAuthClient,
}) {
    let authClient = null;
    let resolvedAuthUrl = '';
    let currentUser = null;
    let syncInFlight = null;
    let syncQueued = null;
    let session = 0; // goes up when the signed-in user changes, so a late sync response is ignored
    let sessionKnown = false; // true once the sign-in service has answered
    let sessionChecks = 0; // checks running now

    function getConfig() {
        const saved = storageGetJSON(STORAGE_KEYS.NEON_CONFIG, null);
        return {
            autoSync: saved && typeof saved.autoSync === 'boolean' ? saved.autoSync : true,
            lastSyncAt: saved && typeof saved.lastSyncAt === 'number' ? saved.lastSyncAt : null,
        };
    }

    function saveConfig(next) {
        storageSetJSON(STORAGE_KEYS.NEON_CONFIG, next);
    }

    async function ensureAuthClient() {
        if (authClient) return authClient;

        if (!resolvedAuthUrl) {
            const response = await fetch('/api/config', { cache: 'no-store' });
            if (!response.ok) {
                throw new Error('Could not load authentication configuration from server.');
            }
            const cfg = await response.json().catch(() => null);
            if (!cfg || !isValidHttpUrl(cfg.authUrl)) {
                throw new Error('Cloud authentication is not configured on the server.');
            }
            // Not cfg.authUrl itself: Safari refuses login cookies from another site, so the server passes requests on.
            // The sign-in client needs a full address.
            resolvedAuthUrl = `${window.location.origin}/api/auth`;
        }

        authClient = createClient(resolvedAuthUrl);
        return authClient;
    }

    function hasUnsyncedChanges() {
        return [store, todosStore, tagsStore, templatesStore].some((s) => s.hasUnsyncedChanges());
    }

    function clearLocalData() {
        session += 1;
        store.resetToEmpty();
        todosStore.resetToEmpty();
        tagsStore.resetToDefaults();
        templatesStore.resetToEmpty();
        onNotesUpdated();
        onTodosUpdated();
        onLibraryUpdated();
    }

    function forgetUser() {
        currentUser = null;
        storageRemove(STORAGE_KEYS.NEON_USER_ID);
        saveConfig({ ...getConfig(), lastSyncAt: null });
    }

    /** Returns false when the user chose to keep the previous account's unsynced changes. */
    function handleUserSwitchIsolation(nextUserId) {
        const previousUserId = storageGet(STORAGE_KEYS.NEON_USER_ID);
        if (previousUserId && previousUserId !== nextUserId) {
            beforeMerge();
            if (hasUnsyncedChanges() && !confirmDiscard('user-switch')) return false;
            clearLocalData();
        }
        storageSet(STORAGE_KEYS.NEON_USER_ID, nextUserId);
        return true;
    }

    /** Someone was signed in here, but the last check got no answer, for example after an offline start. */
    function needsSessionCheck() {
        return !sessionKnown && sessionChecks === 0 && Boolean(storageGet(STORAGE_KEYS.NEON_USER_ID));
    }

    async function restoreSession() {
        const cfg = getConfig();
        sessionChecks += 1;
        try {
            const auth = await ensureAuthClient();
            const { data, error } = await auth.getSession();
            if (error) {
                throw new Error(error.message || 'Could not verify session.');
            }
            sessionKnown = true;

            const user = (data && data.user) || (data && data.session && data.session.user) || null;
            if (!user) {
                currentUser = null;
                session += 1;
                onStatusChange({ state: 'signed-out', message: 'Local only', user: null });
                return null;
            }

            if (!handleUserSwitchIsolation(user.id)) {
                await auth.signOut();
                currentUser = null;
                onStatusChange({
                    state: 'signed-out',
                    message: 'Signed out again. The other account\'s unsynced changes are still on this device.',
                    user: null,
                });
                return null;
            }
            if (!currentUser || currentUser.id !== user.id) session += 1;
            currentUser = user;
            onStatusChange({
                state: cfg.lastSyncAt ? 'synced' : 'signed-in',
                message: 'Signed in',
                user,
                lastSyncAt: cfg.lastSyncAt,
            });

            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
                await syncNow();
            }
            return user;
        } catch (err) {
            const wasSignedIn = Boolean(currentUser || storageGet(STORAGE_KEYS.NEON_USER_ID));
            if (isConnectionProblem(err)) {
                reportOffline(wasSignedIn);
            } else {
                const message = err instanceof Error ? err.message : 'Session check failed.';
                onStatusChange({ state: wasSignedIn ? 'error' : 'signed-out', message, user: currentUser });
            }
            return null;
        } finally {
            sessionChecks -= 1;
        }
    }

    function reportOffline(wasSignedIn = true) {
        onStatusChange(
            wasSignedIn
                ? {
                      state: 'offline',
                      message: 'No connection. Your notes are saved on this device and will sync when you are back online.',
                      user: currentUser,
                  }
                : { state: 'signed-out', message: 'Local only', user: null }
        );
    }

    async function signInWithProvider(provider) {
        const auth = await ensureAuthClient();
        const callbackURL = window.location.href.split('#')[0];
        const result = await auth.signIn.social({
            provider,
            callbackURL,
        });
        if (result && result.error) {
            throw new Error(result.error.message || `Could not sign in with ${provider}.`);
        }
        return result;
    }

    async function signInWithEmail(email, password) {
        const auth = await ensureAuthClient();
        const result = await auth.signIn.email({ email: email.trim(), password });
        if (result && result.error) {
            throw new Error(result.error.message || 'Invalid email or password.');
        }
        return restoreSession();
    }

    async function signUpWithEmail(email, password, name = '') {
        const auth = await ensureAuthClient();
        const cleanEmail = email.trim();
        const cleanName = name.trim() || cleanEmail.split('@')[0] || 'User';
        const result = await auth.signUp.email({
            email: cleanEmail,
            password,
            name: cleanName,
        });
        if (result && result.error) {
            throw new Error(result.error.message || 'Could not create account.');
        }
        return restoreSession();
    }

    /** Upload what is left, then sign out. Resolves to false when the user decided to stay signed in. */
    async function signOut() {
        beforeMerge();
        if (currentUser) {
            await syncNow();
            beforeMerge();
        }
        if (hasUnsyncedChanges() && !confirmDiscard('sign-out')) return false;

        if (authClient) {
            const result = await authClient.signOut();
            if (result && result.error) {
                throw new Error(result.error.message || 'Could not sign out. Your notes are still on this device.');
            }
        }
        forgetUser();
        clearLocalData();
        onStatusChange({ state: 'signed-out', message: 'Local only', user: null, lastSyncAt: null });
        return true;
    }

    async function sendPasswordResetCode(email) {
        const auth = await ensureAuthClient();
        const cleanEmail = email.trim();
        if (!cleanEmail) {
            throw new Error('Please enter your email address.');
        }
        const result = await auth.emailOtp.sendVerificationOtp({
            email: cleanEmail,
            type: 'forget-password',
        });
        if (result && result.error) {
            throw new Error(result.error.message || 'Could not send password reset code.');
        }
        return result;
    }

    async function resetPasswordWithOtp(email, otp, password) {
        const auth = await ensureAuthClient();
        const cleanEmail = email.trim();
        const cleanOtp = otp.trim();
        if (!cleanEmail || !cleanOtp || !password) {
            throw new Error('Enter your email, reset code, and new password.');
        }
        const result = await auth.emailOtp.resetPassword({
            email: cleanEmail,
            otp: cleanOtp,
            password,
        });
        if (result && result.error) {
            throw new Error(result.error.message || 'Could not reset password.');
        }
        return result;
    }

    async function updateProfile({ name, image = '' }) {
        if (!currentUser) {
            throw new Error('Sign in first to edit your profile.');
        }
        const auth = await ensureAuthClient();
        const cleanName = (name || '').trim();
        const cleanImage = (image || '').trim();
        if (!cleanName) {
            throw new Error('Display name cannot be empty.');
        }
        if (cleanImage && !isValidAvatarUrl(cleanImage)) {
            throw new Error('Avatar must be an uploaded image or an http(s):// URL.');
        }

        const result = await auth.updateUser({
            name: cleanName,
            image: cleanImage || null,
        });
        if (result && result.error) {
            throw new Error(result.error.message || 'Could not update profile.');
        }

        currentUser = {
            ...currentUser,
            name: cleanName,
            image: cleanImage || null,
        };
        const cfg = getConfig();
        onStatusChange({
            state: cfg.lastSyncAt ? 'synced' : 'signed-in',
            message: 'Profile updated',
            user: currentUser,
            lastSyncAt: cfg.lastSyncAt,
        });
        return currentUser;
    }

    async function uploadAvatar({ contentType, dataBase64 }) {
        if (!currentUser) {
            throw new Error('Sign in first to upload an avatar.');
        }
        const token = await getAccessToken();
        const response = await fetch('/api/profile/avatar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ contentType, dataBase64 }),
            cache: 'no-store',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.avatarUrl) {
            throw new Error(payload.error || `Avatar upload failed (${response.status}).`);
        }

        await updateProfile({
            name: currentUser.name || currentUser.email || 'User',
            image: payload.avatarUrl,
        });
        return payload.avatarUrl;
    }

    async function removeAvatar() {
        if (!currentUser) {
            throw new Error('Sign in first to remove your avatar.');
        }
        const token = await getAccessToken();
        await fetch('/api/profile/avatar', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        return updateProfile({
            name: currentUser.name || currentUser.email || 'User',
            image: '',
        });
    }

    async function changePassword({ currentPassword, newPassword }) {
        if (!currentUser) {
            throw new Error('Sign in first to change your password.');
        }
        const auth = await ensureAuthClient();
        if (!currentPassword || !newPassword) {
            throw new Error('Enter your current and new password.');
        }
        const result = await auth.changePassword({
            currentPassword,
            newPassword,
            revokeOtherSessions: false,
        });
        if (result && result.error) {
            throw new Error(result.error.message || 'Could not update password.');
        }
        return result;
    }

    async function deleteAccount() {
        if (!currentUser) {
            throw new Error('Sign in first to delete your account.');
        }
        const token = await getAccessToken();
        const response = await fetch('/api/account', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(payload.error || `Could not delete account (${response.status}).`);
        }

        if (authClient) {
            try {
                await authClient.signOut();
            } catch {
                // Session was already removed via cascade delete
            }
        }
        forgetUser();
        clearLocalData();
        onStatusChange({
            state: 'signed-out',
            message: 'Account deleted permanently',
            user: null,
            lastSyncAt: null,
        });
    }

    async function getAccessToken() {
        const auth = await ensureAuthClient();
        const { data, error } = await auth.token();
        if (error || !data || !data.token) {
            throw new Error((error && error.message) || 'Session expired. Please sign in again.');
        }
        return data.token;
    }

    /** Upload a list in batches and return the server's full reply. */
    async function push(url, field, list, isCurrent) {
        const batches = splitIntoBatches(list);
        let payload = {};
        for (let i = 0; i < batches.length; i += 1) {
            const token = await getAccessToken();
            // Never send one user's data with another user's token
            if (!isCurrent()) throw new SyncCancelled();
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ [field]: batches[i], partial: i < batches.length - 1 }),
                cache: 'no-store',
            });
            payload = await response.json().catch(() => ({}));
            if (!isCurrent()) throw new SyncCancelled();
            if (response.status >= 500) {
                throw new Error('The server had a problem. Your notes are saved on this device and will sync later.');
            }
            if (response.status === 413) {
                // Anything this long travels in a batch of its own
                const { title, name } = batches[i][0];
                throw new Error(`“${title || name}” is too long to sync. Split it into shorter parts.`);
            }
            if (!response.ok) {
                throw new Error(payload.error || `Sync failed (${response.status}).`);
            }
        }
        if (!Array.isArray(payload[field])) throw new Error('Unexpected reply from the server.');
        beforeMerge();
        return payload;
    }

    async function runSync() {
        const startedIn = session;
        const isCurrent = () =>
            session === startedIn &&
            Boolean(currentUser) &&
            // Another tab may have signed out or switched accounts
            storageGet(STORAGE_KEYS.NEON_USER_ID) === currentUser.id;
        onStatusChange({ state: 'syncing', message: 'Syncing notes...', user: currentUser });

        try {
            let saved = true;

            const purgedIds = store.getPendingPurges();
            const outgoingNotes = [
                ...store.getUnsynced().map(({ isStarter, fromRemote, syncedAt, ...note }) => note),
                ...purgedIds.map((id) => ({ id, title: '', content: '', purged: true })),
            ];
            const notesReply = await push('/api/notes/sync', 'notes', outgoingNotes, isCurrent);
            store.confirmPurges(purgedIds);
            const notesMerge = store.mergeRemoteNotes(notesReply.notes, notesReply.purgedIds);
            saved = saved && notesMerge.saved;
            if (notesMerge.changed) onNotesUpdated();

            const todosReply = await push('/api/todos/sync', 'todos', todosStore.getUnsynced(), isCurrent);
            const todosMerge = todosStore.mergeRemoteTodos(todosReply.todos);
            saved = saved && todosMerge.saved;
            if (todosMerge.changed) onTodosUpdated();

            const libraryReply = await push(
                '/api/library/sync',
                'items',
                [
                    ...tagsStore.getUnsynced().map((t) => ({ ...t, kind: 'tag' })),
                    ...templatesStore.getUnsynced().map((t) => ({ ...t, kind: 'template' })),
                ],
                isCurrent
            );
            const tagsMerge = tagsStore.mergeRemote(libraryReply.items.filter((i) => i.kind === 'tag'));
            const templatesMerge = templatesStore.mergeRemote(
                libraryReply.items.filter((i) => i.kind === 'template')
            );
            saved = saved && tagsMerge.saved && templatesMerge.saved;
            if (tagsMerge.changed || templatesMerge.changed) onLibraryUpdated();

            if (!saved) {
                throw new Error('Synced to the cloud, but this browser has no room left to keep a local copy.');
            }

            const now = Date.now();
            saveConfig({ ...getConfig(), lastSyncAt: now });
            onStatusChange({ state: 'synced', message: 'Synced', user: currentUser, lastSyncAt: now });
            return { ok: true, lastSyncAt: now };
        } catch (err) {
            if (err instanceof SyncCancelled) return { ok: false, error: 'Sync cancelled.' };
            const message = err instanceof Error ? err.message : 'Sync failed.';
            if (isCurrent()) {
                if (isConnectionProblem(err)) reportOffline();
                else onStatusChange({ state: 'error', message, user: currentUser });
            }
            return { ok: false, error: message };
        }
    }

    /** Sync now. While a sync is running, one more run is queued and its result returned. */
    function syncNow() {
        if (!currentUser) {
            return Promise.resolve({ ok: false, error: 'Sign in to sync across devices.' });
        }
        if (syncInFlight) {
            if (!syncQueued) {
                syncQueued = syncInFlight.then(() => {
                    syncQueued = null;
                    return syncNow();
                });
            }
            return syncQueued;
        }
        syncInFlight = runSync().finally(() => {
            syncInFlight = null;
        });
        return syncInFlight;
    }

    async function shareNote({ noteId, title, content }) {
        if (!currentUser) {
            throw new Error('Sign in to create a shareable note link.');
        }
        if (content.length > MAX_SHARED_CHARS) {
            throw new Error('This note is too long to share. The limit is 1 million characters.');
        }
        const token = await getAccessToken();
        const res = await fetch('/api/notes/share', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ noteId, title, content }),
            cache: 'no-store',
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload.shareUrl) {
            throw new Error(payload.error || 'Could not create share link.');
        }
        return payload;
    }

    async function unshareNote(noteId) {
        if (!currentUser) {
            throw new Error('Sign in first.');
        }
        const token = await getAccessToken();
        const res = await fetch(`/api/notes/share/${encodeURIComponent(noteId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(payload.error || 'Could not revoke share link.');
        }
        return Boolean(payload.revoked);
    }

    async function assistNote({ mode, text }) {
        // Signed-out text never leaves the device
        if (!currentUser || text.length > MAX_ASSIST_CHARS) return localAssist(mode, text);

        const token = await getAccessToken();
        const res = await fetch('/api/ai/assist', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ mode, text }),
            cache: 'no-store',
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(payload.error || 'AI assist request failed.');
        }
        return payload;
    }

    function updateSettings({ autoSync }) {
        const prev = getConfig();
        const next = {
            autoSync: autoSync !== undefined ? Boolean(autoSync) : prev.autoSync,
            lastSyncAt: prev.lastSyncAt,
        };
        saveConfig(next);
        return next;
    }

    return {
        getConfig,
        getUser: () => currentUser,
        updateSettings,
        needsSessionCheck,
        restoreSession,
        signInWithProvider: plainErrors(signInWithProvider),
        signInWithEmail: plainErrors(signInWithEmail),
        signUpWithEmail: plainErrors(signUpWithEmail),
        sendPasswordResetCode: plainErrors(sendPasswordResetCode),
        resetPasswordWithOtp: plainErrors(resetPasswordWithOtp),
        updateProfile: plainErrors(updateProfile),
        uploadAvatar: plainErrors(uploadAvatar),
        removeAvatar: plainErrors(removeAvatar),
        changePassword: plainErrors(changePassword),
        deleteAccount: plainErrors(deleteAccount),
        shareNote: plainErrors(shareNote),
        unshareNote: plainErrors(unshareNote),
        assistNote: plainErrors(assistNote),
        signOut: plainErrors(signOut),
        syncNow,
    };
}
