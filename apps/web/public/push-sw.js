/* Importé par le service worker généré. Affiche le rappel, toujours neutre : jamais de nom de médicament
   sur un écran verrouillé, même si le serveur en envoyait un. */
self.addEventListener('push', (event) => {
  const NEUTRAL = 'C’est l’heure de votre rappel Salissa.';
  event.waitUntil(
    self.registration.showNotification('Salissa', {
      body: NEUTRAL,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'salissa-reminder',
      renotify: true,
      data: { url: '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => 'focus' in client);
      return open ? open.focus() : self.clients.openWindow('/');
    }),
  );
});
