// Network first, so a new release shows at once; the last good copy is used when there is no connection.
// The family server (another origin) is never cached here.
const CACHE = 'family-v1';
const CDN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e =>
{
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || !(url.origin === location.origin ? url.pathname.startsWith('/family') : CDN.includes(url.hostname))) return;
  const page = req.mode === 'navigate';
  const key = page ? '/family/' : req;          // any ?query of the page shares one offline copy
  e.respondWith(fetch(req, page ? { cache: 'no-cache' } : undefined)
    .then(res =>
    {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    })
    .catch(async () => (await caches.match(key)) || Response.error()));
});
