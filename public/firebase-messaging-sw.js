/* eslint-disable no-undef */
/**
 * Zuggi Freight — Firebase Cloud Messaging (FCM) Background Service Worker
 * Handles background Web Push notifications for new loads, driver bids, and trip status milestones.
 */

importScripts('https://www.gstatic.com/firebasejs/11.0.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.1/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: 'AIzaSyDWaJfSKaoRgEMSVbMEDBOSyKL8SGUL0vE',
  authDomain: 'zuggi-app.firebaseapp.com',
  projectId: 'zuggi-app',
  storageBucket: 'zuggi-app.firebasestorage.app',
  messagingSenderId: '51390530344',
  appId: '1:51390530344:web:70a4fd4f11afa6e6e8861d'
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const messaging = firebase.messaging();

// Display rich push notification popup when app is in background or closed
messaging.onBackgroundMessage((payload) => {
  const title =
    payload?.notification?.title ||
    payload?.data?.title ||
    'Zuggi Freight Alert';

  const body =
    payload?.notification?.body ||
    payload?.data?.body ||
    'You have a new commercial load or trip update on Zuggi.';

  const targetUrl =
    payload?.fcmOptions?.link ||
    payload?.data?.url ||
    '/';

  const notificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/favicon-48x48.png',
    tag: payload?.data?.loadId ? `zuggi-load-${payload.data.loadId}` : 'zuggi-push',
    requireInteraction: payload?.data?.type === 'new_load',
    data: {
      url: targetUrl,
      loadId: payload?.data?.loadId || '',
      type: payload?.data?.type || 'general'
    }
  };

  self.registration.showNotification(title, notificationOptions);
});

// Focus existing Zuggi tab or open target route when the user taps a push notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification?.data && event.notification.data.url) || '/';
  // Restrict navigation strictly to same-origin relative paths
  const safePath = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';
  const destinationUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus();
          if ('navigate' in client && safePath !== '/') {
            return client.navigate(destinationUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destinationUrl);
      }
      return undefined;
    })
  );
});
