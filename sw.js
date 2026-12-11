/* Flora Medici Service Worker
 * - "Network first": Ist das Handy online, wird beim Start immer die neueste Version geladen (= automatische Updates).
 *   Offline wird die zuletzt gespeicherte Version genutzt.
 * - Empfängt Push-Mitteilungen (Erinnerungen) und öffnet beim Antippen die passende Pflanze.
 */
const CACHE_VERSION = 'floramedici-v2.4.2';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/main.js', 'js/util.js', 'js/db.js', 'js/ai.js', 'js/reminders.js', 'js/viewer.js',
  'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('floramedici-') && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Nur eigene Dateien behandeln – KI- und GitHub-Anfragen laufen direkt.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('index.html')))
  );
});

/* ---------- Mitteilungen ---------- */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'Flora Medici';
  const body = data.body || 'Deine Pflanzen warten auf dich 🌿';
  event.waitUntil((async () => {
    let status = 'angezeigt';
    try {
      await self.registration.showNotification(title, {
        body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
        tag: data.tag || data.id || undefined, data: { url: data.url || './' },
      });
    } catch (e) {
      // Fallback: so einfach wie möglich anzeigen (iOS beendet sonst das Abo nach stillen Pushes)
      status = `einfach angezeigt (${e && e.message})`;
      try { await self.registration.showNotification(title, { body, data: { url: data.url || './' } }); } catch (e2) { status = `Fehler: ${e2 && e2.message}`; }
    }
    try { if (self.navigator.setAppBadge) await self.navigator.setAppBadge(); } catch { /* egal */ }
    await logPush({ t: Date.now(), title, body, status });
  })());
});

/* Empfangsprotokoll: zeigt in den Einstellungen, welche Mitteilungen das Gerät wirklich erreicht haben */
async function logPush(entry) {
  try {
    const c = await caches.open('fm-pushlog');
    const old = await c.match('log');
    const list = old ? await old.json() : [];
    list.unshift(entry);
    await c.put('log', new Response(JSON.stringify(list.slice(0, 30)), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* egal */ }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === target.origin) {
        await w.focus();
        w.postMessage({ type: 'navigate', hash: target.hash });
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
