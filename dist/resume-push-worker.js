self.addEventListener('push', event => {
  const message = event.data?.json();
  if (!message) return;
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    icon: '/resourcify-symbol.svg',
    tag: `resume-${message.id}`,
  }));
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
