/**
 * Zuggi Freight — Firebase Web App & Cloud Messaging (FCM) Initialization
 * Configured for the Zuggi FCM project (`zuggi-app`) using a dedicated named
 * Firebase app instance so it coexists cleanly with Firestore.
 */

import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';

export const firebaseConfig = {
  apiKey: 'AIzaSyDWaJfSKaoRgEMSVbMEDBOSyKL8SGUL0vE',
  authDomain: 'zuggi-app.firebaseapp.com',
  projectId: 'zuggi-app',
  storageBucket: 'zuggi-app.firebasestorage.app',
  messagingSenderId: '51390530344',
  appId: '1:51390530344:web:70a4fd4f11afa6e6e8861d'
};

export const FIREBASE_VAPID_KEY =
  'BKs-zLJjQm2htSljiRGFDgJ1DZCMoLAeLqU1xRKARckjj8VnXZefmXDc3EWkz5G6sTYMEj3J4uZgoHUj11S0TM8';

const FCM_APP_NAME = 'zuggi-fcm';

// Initialize dedicated named Firebase app for FCM Web Push (isolated from default Firestore app)
export const firebaseApp =
  getApps().find((app) => app.name === FCM_APP_NAME) || initializeApp(firebaseConfig, FCM_APP_NAME);

let cachedMessagingPromise = null;

/**
 * Safely returns the Firebase Messaging instance when supported in the current browser context.
 */
export async function getFirebaseMessaging() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return null;

  if (!cachedMessagingPromise) {
    cachedMessagingPromise = isSupported()
      .then((supported) => (supported ? getMessaging(firebaseApp) : null))
      .catch(() => null);
  }
  return cachedMessagingPromise;
}

/**
 * Requests browser notification permission, registers /firebase-messaging-sw.js,
 * and resolves the device's FCM Web Push token using FIREBASE_VAPID_KEY.
 */
export async function requestWebPushFcmToken() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return null;
  if (!FIREBASE_VAPID_KEY) return null;

  try {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return null;
    }

    const messaging = await getFirebaseMessaging();
    if (!messaging) return null;

    const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope'
    });

    const token = await getToken(messaging, {
      vapidKey: FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: swRegistration
    });

    return token ? String(token).trim() : null;
  } catch (err) {
    console.warn('[FCM Web Push Notice]', err?.message || 'Unable to fetch FCM token');
    return null;
  }
}

/**
 * Subscribes to foreground FCM messages while the Zuggi tab is active.
 */
export async function subscribeForegroundFcmMessages(handler) {
  const messaging = await getFirebaseMessaging();
  if (!messaging || typeof handler !== 'function') {
    return () => {};
  }
  return onMessage(messaging, handler);
}

export default firebaseApp;
