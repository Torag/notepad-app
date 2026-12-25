const CACHE_NAME = 'notepad-pwa-v29';

const APP_SHELL = [
    './',
    './index.html',
    './manifest.webmanifest',
    './assets/favicon.svg',
    './assets/icon-192.png',
    './assets/icon-512.png',
    './assets/avatars/avatar-1.svg',
    './assets/avatars/avatar-2.svg',
    './assets/avatars/avatar-3.svg',
    './assets/avatars/avatar-4.svg',
    './assets/avatars/avatar-5.svg',
    './assets/avatars/avatar-6.svg',
    './assets/avatars/avatar-7.svg',
    './assets/avatars/avatar-8.svg',
    './css/styles.css',
    './js/app.bundle.js',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key !== CACHE_NAME)
                        .map((key) => caches.delete(key))
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    // Shared notes must never be kept, or a revoked link would still open offline
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/share/')) return;

    // Network-first for all same-origin assets so updates take effect immediately,
    // falling back to cache when offline.
    event.respondWith(
        fetch(request)
            .then((response) => {
                if (response && response.ok && response.type === 'basic') {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                }
                return response;
            })
            .catch(() => {
                if (request.mode === 'navigate') {
                    return caches.match('./index.html');
                }
                return caches.match(request);
            })
    );
});
