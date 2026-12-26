/*
 * Keeps a copy of the app, so it opens without a network. Filled in by scripts/offline-plugin.ts after a build.
 *
 * FILES maps every file of this build to a hash of its content. Files are stored under name and hash, so an
 * update only downloads what changed. The engine and the Maia networks are large and are stored when first used.
 *
 * It also adds the two headers that let the threaded engine run, for hosts that can't send them.
 */
const FILES = __FILES__;
const SHELL = __SHELL__;
const STORE = 'hindsight';
const BASE = new URL('./', self.location.href);

const keyOf = (file) => new URL(`${file}?v=${FILES[file]}`, BASE).href;

/** As scripts/offline-plugin.ts writes it: the first 12 hex digits of SHA-256. */
async function hashOf(res) {
  const digest = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
  return Array.from(new Uint8Array(digest, 0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchInto(cache, file) {
  // Past the browser's own cache: it may still hold the previous version.
  const res = await fetch(new URL(file === 'index.html' ? './' : file, BASE), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  // So may the host's: GitHub Pages goes on sending old files for up to ten minutes. One kept by mistake would stay
  // and mix two versions. Some servers unpack .gz files on the way, so those can't be compared.
  if (!file.endsWith('.gz') && (await hashOf(res.clone())) !== FILES[file]) throw new Error(`${file}: not this version`);
  await cache.put(keyOf(file), res.clone());
  return res;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STORE);
    await Promise.all(SHELL.map(async (file) => (await cache.match(keyOf(file))) ?? fetchInto(cache, file)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STORE);
    const current = new Set(Object.keys(FILES).map(keyOf));
    for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'take-over') self.skipWaiting();
  // Large files the app will want soon.
  if (Array.isArray(event.data?.keep)) {
    event.waitUntil((async () => {
      const cache = await caches.open(STORE);
      for (const file of event.data.keep) {
        if (Object.hasOwn(FILES, file) && !(await cache.match(keyOf(file)))) await fetchInto(cache, file).catch(() => {});
      }
    })());
  }
});

function isolated(res) {
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return;
  const file = decodeURIComponent(url.pathname.slice(BASE.pathname.length)) || 'index.html';
  if (!Object.hasOwn(FILES, file)) return;
  event.respondWith((async () => {
    const cache = await caches.open(STORE);
    const res = (await cache.match(keyOf(file))) ?? (await fetchInto(cache, file).catch(() => null)) ?? (await fetch(request));
    return isolated(res);
  })());
});
