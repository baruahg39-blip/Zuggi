/**
 * Zuggi Freight — Frontend FCM Push Notification Client
 * - Registers logged-in Shipper/Driver browser push token into Supabase via POST /api/notify/register-token
 * - Listens to foreground push payloads and shows live Zuggi toast alerts
 * - Triggers POST /api/notify/new-load when a shipper publishes a load
 * - Triggers POST /api/notify/load-status on driver bids, load acceptance, and trip/POD milestones
 */

import { requestWebPushFcmToken, subscribeForegroundFcmMessages } from '../firebase.js';
import { showToast } from '../components/shared/Toast';
import type { User } from '../types';

export interface NewLoadPushPayload {
  loadId: string;
  pickupCity: string;
  dropCity: string;
  vehicleType: string;
  freightAmount: number;
}

export interface LoadStatusPushPayload {
  targetUserId: string;
  title: string;
  body: string;
  loadId?: string;
}

const lastRegisteredByUser = new Map<string, string>();

/**
 * Called automatically on user login (both Shipper and Driver/Partner).
 * Requests browser notification permission, fetches the FCM token via VAPID key,
 * saves it to Supabase `zuggi_users.fcm_token`, and binds foreground message toasts.
 */
export async function setupFcmPushForUser(
  user: User,
  buildAuthHeaders: (includeJson?: boolean) => Record<string, string>
): Promise<() => void> {
  if (typeof window === 'undefined' || !user?.id) {
    return () => {};
  }

  let unsubscribeForeground: () => void = () => {};

  try {
    const token = await requestWebPushFcmToken();
    if (token && lastRegisteredByUser.get(user.id) !== token) {
      const res = await fetch('/api/notify/register-token', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({
          userId: user.id,
          fcmToken: token
        })
      });
      if (res.ok) {
        lastRegisteredByUser.set(user.id, token);
      }
    }

    unsubscribeForeground = await subscribeForegroundFcmMessages((payload: any) => {
      const title = payload?.notification?.title || payload?.data?.title || 'Zuggi Notification';
      const body = payload?.notification?.body || payload?.data?.body || '';
      const message = body ? `${title} — ${body}` : title;
      showToast(message, 'info');
    });
  } catch {
    // Non-blocking: push permissions may be declined or unsupported in the current browser
  }

  return () => {
    try {
      unsubscribeForeground();
    } catch {
      // ignore cleanup errors
    }
  };
}

/**
 * Triggers POST /api/notify/new-load whenever a shipper posts a new load.
 */
export function triggerNewLoadPushNotification(
  payload: NewLoadPushPayload,
  buildAuthHeaders: (includeJson?: boolean) => Record<string, string>
): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (!payload.loadId || !payload.pickupCity || !payload.dropCity) return;

  fetch('/api/notify/new-load', {
    method: 'POST',
    credentials: 'include',
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      loadId: payload.loadId,
      pickupCity: payload.pickupCity,
      dropCity: payload.dropCity,
      vehicleType: payload.vehicleType,
      freightAmount: payload.freightAmount
    })
  }).catch(() => {});
}

/**
 * Triggers POST /api/notify/load-status whenever a driver accepts/bids on a load
 * or updates trip status (Pickup / Loading / In-Transit / Destination / POD Uploaded).
 */
export function triggerLoadStatusPushNotification(
  payload: LoadStatusPushPayload,
  buildAuthHeaders: (includeJson?: boolean) => Record<string, string>
): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (!payload.targetUserId || !payload.title || !payload.body) return;

  fetch('/api/notify/load-status', {
    method: 'POST',
    credentials: 'include',
    headers: buildAuthHeaders(true),
    body: JSON.stringify({
      targetUserId: payload.targetUserId,
      title: payload.title,
      body: payload.body,
      loadId: payload.loadId || ''
    })
  }).catch(() => {});
}
