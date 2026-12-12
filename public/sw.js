/* Minimal service worker: caches the app shell so the app opens without a connection.
   It never caches Supabase or any cross-origin request, so records are never served stale. */
const CACHE = 'qms-shell-v1'
const SHELL = ['/', '/login', '/manifest.webmanifest', '/icons/icon-192.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { caches.open(CACHE).then((c) => c.put(req, r.clone())); return r }).catch(() => caches.match(req).then((r) => r || caches.match('/'))))
    return
  }
  if (url.pathname.startsWith('/_next/static') || url.pathname.startsWith('/icons')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { caches.open(CACHE).then((c) => c.put(req, r.clone())); return r })))
  }
})
