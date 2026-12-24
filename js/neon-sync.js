import { createAuthClient } from '@neon/auth';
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

function isValidAvatarUrl(value) {
    if (!value) return false;
    if (value.startsWith('/api/avatars/') || value.startsWith('/assets/avatars/')) return true;
    return isValidHttpUrl(value);
}

/**
 * Create a multi-user Neon Auth + Postgres backend sync manager.
 * @param {object} params
 * @param {ReturnType<import('./notes-store.js').createNotesStore>} params.store
 * @param {ReturnType<import('./todos-store.js').createTodosStore>} [params.todosStore]
 * @param {() => void} params.onNotesUpdated
 * @param {() => void} [params.onTodosUpdated]
 * @param {(status: { state: string, message: string, user?: object|null, lastSyncAt?: number|null }) => void} params.onStatusChange
 * @param {(url: string) => object} [params.createClient]
 */
export function createNeonSyncManager({
    store,
    todosStore = null,
    onNotesUpdated,
    onTodosUpdated = () => {},
    onStatusChange,
    createClient = createAuthClient,
}) {
    let authClient = null;
    let resolvedAuthUrl = '';
    let currentUser = null;
    let syncInFlight = false;
    let syncQueued = false;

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
            const cfg = await response.json();
            if (!cfg || !isValidHttpUrl(cfg.authUrl)) {
                throw new Error('Cloud authentication is not configured on the server.');
            }
            resolvedAuthUrl = cfg.authUrl.replace(/\/+$/, '');
        }

        authClient = createClient(resolvedAuthUrl);
        return authClient;
    }

    function handleUserSwitchIsolation(nextUserId) {
        const previousUserId = storageGet(STORAGE_KEYS.NEON_USER_ID);
        if (previousUserId && previousUserId !== nextUserId) {
            store.resetToEmpty();
            if (todosStore) todosStore.resetToEmpty();
            onNotesUpdated();
            onTodosUpdated();
        }
        storageSet(STORAGE_KEYS.NEON_USER_ID, nextUserId);
    }

    async function restoreSession() {
        const cfg = getConfig();
        try {
            const auth = await ensureAuthClient();
            const { data, error } = await auth.getSession();
            if (error) {
                throw new Error(error.message || 'Could not verify session.');
            }

            const user = (data && data.user) || (data && data.session && data.session.user) || null;
            currentUser = user;

            if (!user) {
                onStatusChange({ state: 'signed-out', message: 'Local only', user: null });
                return null;
            }

            handleUserSwitchIsolation(user.id);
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
            const message = err instanceof Error ? err.message : 'Session check failed.';
            onStatusChange({ state: 'error', message, user: currentUser });
            return null;
        }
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

    async function signOut() {
        if (authClient) {
            await authClient.signOut();
        }
        currentUser = null;
        storageRemove(STORAGE_KEYS.NEON_USER_ID);

        const cfg = getConfig();
        saveConfig({ ...cfg, lastSyncAt: null });

        store.resetToEmpty();
        if (todosStore) todosStore.resetToEmpty();
        onNotesUpdated();
        onTodosUpdated();
        onStatusChange({ state: 'signed-out', message: 'Local only', user: null, lastSyncAt: null });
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
        currentUser = null;
        storageRemove(STORAGE_KEYS.NEON_USER_ID);
        const cfg = getConfig();
        saveConfig({ ...cfg, lastSyncAt: null });
        store.resetToEmpty();
        if (todosStore) todosStore.resetToEmpty();
        onNotesUpdated();
        onTodosUpdated();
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

    async function syncNow() {
        if (!currentUser) {
            return { ok: false, error: 'Sign in to sync across devices.' };
        }

        if (syncInFlight) {
            syncQueued = true;
            return { ok: true, queued: true };
        }

        syncInFlight = true;
        onStatusChange({ state: 'syncing', message: 'Syncing notes...', user: currentUser });

        try {
            const token = await getAccessToken();
            const payloadNotes =
                typeof store.getSyncableNotes === 'function'
                    ? store.getSyncableNotes()
                    : store.getAllNotesRaw();
            const sentPurgedIds = payloadNotes
                .filter((n) => n && n.purged === true)
                .map((n) => n.id);
            const response = await fetch('/api/notes/sync', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ notes: payloadNotes }),
                cache: 'no-store',
            });

            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(payload.error || `Sync failed (${response.status}).`);
            }

            const remoteNotes = Array.isArray(payload.notes) ? payload.notes : [];
            const remotePurgedIds = Array.isArray(payload.purgedIds) ? payload.purgedIds : [];
            const mergeResult = store.mergeRemoteNotes(remoteNotes, remotePurgedIds);
            if (typeof store.clearPurgedIds === 'function') {
                store.clearPurgedIds(sentPurgedIds);
            }
            if (mergeResult.changed) {
                onNotesUpdated();
            }

            if (todosStore) {
                const todoRes = await fetch('/api/todos/sync', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ todos: todosStore.getAllTodosRaw() }),
                    cache: 'no-store',
                });
                const todoPayload = await todoRes.json().catch(() => ({}));
                if (!todoRes.ok) {
                    throw new Error(todoPayload.error || `Todo sync failed (${todoRes.status}).`);
                }
                const remoteTodos = Array.isArray(todoPayload.todos) ? todoPayload.todos : [];
                const todoMerge = todosStore.mergeRemoteTodos(remoteTodos);
                if (todoMerge.changed) {
                    onTodosUpdated();
                }
            }

            const now = Date.now();
            const cfg = getConfig();
            saveConfig({ ...cfg, lastSyncAt: now });
            onStatusChange({ state: 'synced', message: 'Synced', user: currentUser, lastSyncAt: now });
            return {
                ok: true,
                lastSyncAt: now,
            };
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Sync failed.';
            onStatusChange({ state: 'error', message, user: currentUser });
            return { ok: false, error: message };
        } finally {
            syncInFlight = false;
            if (syncQueued) {
                syncQueued = false;
                syncNow();
            }
        }
    }

    async function shareNote({ noteId, title, content }) {
        if (!currentUser) {
            throw new Error('Sign in to create a shareable note link.');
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
        const res = await fetch('/api/ai/assist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
        restoreSession,
        signInWithProvider,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordResetCode,
        resetPasswordWithOtp,
        updateProfile,
        uploadAvatar,
        removeAvatar,
        changePassword,
        deleteAccount,
        shareNote,
        unshareNote,
        assistNote,
        signOut,
        syncNow,
    };
}
