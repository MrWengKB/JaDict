/*
 * 离线支持。
 * - 页面、脚本、样式：先走网络，断网时用缓存，所以更新会自动到达。
 * - 词典数据（地址带 ?v=...）：先用缓存，因为同一版本的内容不会变。
 */
const CORE = 'jadict-core';
const DATA = 'jadict-data-';
const FILES = ['./', 'about.html', 'style.css', 'js/app.js', 'js/forms.js',
  'manifest.webmanifest', 'favicon.svg?v=2', 'icons/icon-192.png?v=2', 'icons/icon-512.png?v=2', 'icons/apple-touch-icon.png?v=2', 'icons/icon-512-maskable.png?v=2'];

self.addEventListener('install', event => event.waitUntil((async () => {
  const core = await caches.open(CORE);
  await core.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const v = url.searchParams.get('v');
  event.respondWith(v && url.pathname.includes('/data/') ? cacheFirst(req, v) : networkFirst(req));
});

async function cacheFirst(req, v) {
  const cache = await caches.open(DATA + v);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CORE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
