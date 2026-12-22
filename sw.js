const CACHE = 'parva-lazhichka-v6';
const STATE_CACHE = 'parva-reminder'; // foods in progress, written by index.html
const ASSETS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE && k !== STATE_CACHE).map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Network-first for index.html — always serve latest version
  if (url.pathname === '/' || url.pathname === '/index.html') {
    e.respondWith(
      fetch(e.request)
        .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache-first for everything else
  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request).catch(() => caches.match('/index.html')))
  );
});

function reminderLine(i) {
  const day = Math.floor((new Date() - new Date(i.startDate)) / 86400000) + 1;
  const food = i.baby ? `${i.baby}, ${i.food}` : i.food;
  return day > i.introDays
    ? `${food}: дните за въвеждане минаха. Отбележи как мина.`
    : `${food}: ден ${day} от ${i.introDays}. Как мина днес?`;
}

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const saved = await (await caches.open(STATE_CACHE)).match('/reminder-state');
    const intros = saved ? await saved.json() : [];
    await self.registration.showNotification('Първа Лъжичка', {
      body: intros.length ? intros.map(reminderLine).join('\n') : 'Сега не въвеждаш нова храна. Виж коя може да е следващата.',
      icon: '/icon-192.png',
      tag: 'reminder',
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(w => w.length ? w[0].focus() : self.clients.openWindow('/')));
});
