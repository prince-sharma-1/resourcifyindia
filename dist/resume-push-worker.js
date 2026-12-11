self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

self.addEventListener('push', event => {
  const message = event.data?.json();
  if (!message) return;
  event.waitUntil((async () => {
    await self.registration.showNotification(message.title, {
      body: message.body,
      icon: '/resourcify-symbol.svg',
      tag: `resume-${message.id}`,
    });
    const cache = await caches.open('resourcify-push-receipt');
    await cache.put('/last-resume-notification', Response.json({ id: message.id, receivedAt: Date.now() }));
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const home = new URL('/', self.location.origin);
    const existing = tabs.find(tab => tab.url === home.href);
    if (existing) return existing.focus();
    return self.clients.openWindow(home.href);
  })());
});
