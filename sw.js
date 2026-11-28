// Recibe los avisos push del servidor (llegan aunque la app esté cerrada). No cachea nada.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
    let d = {};
    try { d = e.data ? e.data.json() : {} } catch (err) { d = { body: e.data && e.data.text() } }
    e.waitUntil(self.registration.showNotification(d.title || 'Calendario', {
        body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: 'icon-192.png', badge: 'icon-192.png', lang: 'es',
        data: { url: d.url || './' },
    }));
});
self.addEventListener('notificationclick', e => {
    e.notification.close();
    const url = (e.notification.data && e.notification.data.url) || './';
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        .then(cs => cs.length ? cs[0].focus() : self.clients.openWindow(url)));
});
