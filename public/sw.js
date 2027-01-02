const CACHE_NAME = 'lifexp-cache-__BUILD_ID__';
const scopeUrl = new URL(self.registration.scope);
const appShell = ['./', 'manifest.webmanifest', 'favicon.svg', 'icons.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', /* BUILD_ASSETS */]
  .map(path => new URL(path, scopeUrl).href);
self.addEventListener('install', event => {
  // Cache the complete version before it can become active. Don't force open windows to reload.
  // cache: 'reload' skips the browser's HTTP cache. GitHub Pages lets files be reused for ten
  // minutes, so without it a new version could be stored with the previous version's files.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(appShell.map(url => new Request(url, { cache: 'reload' })))));
});
// The page asks for this when nothing is being typed or open, and then loads the new version.
self.addEventListener('message', event => { if (event.data === 'use-now') self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('lifexp-cache-') && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache => {
    // Keep the active version's HTML and hashed assets together, avoiding page reloads during use.
    if (event.request.mode === 'navigate') return (await cache.match(scopeUrl.href)) ?? fetch(event.request);
    const cached = await cache.match(event.request, { ignoreVary: true });
    return cached ?? fetch(event.request);
  }));
});
