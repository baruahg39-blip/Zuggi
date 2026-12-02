/**
 * Zuggi Freight — Firebase Cloud Messaging (FCM) Web Push Service
 * - Initializes firebase-admin using server-side environment variables:
 *   FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 * - POST /api/notify/register-token : Saves authenticated user's FCM token to Supabase (zuggi_users.fcm_token)
 * - POST /api/notify/new-load       : Multicast push notification to all drivers with a registered fcm_token
 * - POST /api/notify/load-status    : Direct push notification to a specific targetUserId (shipper/driver)
 */

import express from 'express';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getMessaging, type Messaging, type SendResponse } from 'firebase-admin/messaging';
import rateLimit from 'express-rate-limit';
import {
  verifyUserTokenFromReq,
  verifyAdminTokenFromReq,
  isCsrfSafeMutation,
  isPartnerRole,
  findSupabaseLoadById,
  saveUserFcmTokenInSupabase,
  getDriverFcmTokensFromSupabase,
  getUserFcmTokenFromSupabase,
  clearStaleFcmTokensInSupabase
} from './supabase.js';

const FCM_MULTICAST_BATCH_SIZE = 500;

const STALE_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

let fcmAdminInitialized = false;
let fcmInitAttempted = false;
let fcmInitError: string | null = null;

function getFirebaseAdminCredentials(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawPrivateKey = String(process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

export function ensureFirebaseAdminInitialized(): Messaging | null {
  if (fcmAdminInitialized && getApps().length > 0) {
    return getMessaging();
  }

  const creds = getFirebaseAdminCredentials();
  if (!creds) {
    if (!fcmInitAttempted) {
      fcmInitAttempted = true;
      fcmInitError = 'FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY not configured.';
    }
    return null;
  }

  try {
    if (getApps().length === 0) {
      initializeApp({
        credential: cert({
          projectId: creds.projectId,
          clientEmail: creds.clientEmail,
          privateKey: creds.privateKey
        })
      });
    }
    fcmAdminInitialized = true;
    fcmInitAttempted = true;
    fcmInitError = null;
    return getMessaging();
  } catch (err: any) {
    fcmInitAttempted = true;
    fcmInitError = err?.message || 'Failed to initialize firebase-admin';
    console.error('[FCM Init Error]', fcmInitError);
    return null;
  }
}

export function isFcmConfigured(): boolean {
  return Boolean(getFirebaseAdminCredentials());
}

// Rate limiter to prevent push notification abuse
const notifyRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many notification requests. Please slow down.' }
});

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function formatFreightInr(amount: unknown): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 'Open Bid';
  return Math.round(num).toLocaleString('en-IN');
}

export const fcmRouter = express.Router();

// Ensure all notification endpoints are protected by rate limiting and CSRF mutation checks
fcmRouter.use(notifyRateLimiter);

/**
 * POST /api/notify/register-token
 * Persists the logged-in user's Web Push FCM token to Supabase `zuggi_users.fcm_token`.
 */
fcmRouter.post('/register-token', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden cross-site request.' });
  }

  const userSession = verifyUserTokenFromReq(req);
  const isAdmin = verifyAdminTokenFromReq(req);
  if (!userSession && !isAdmin) {
    return res.status(401).json({ success: false, message: 'Authentication required to register push token.' });
  }

  const rawToken = sanitizeText(req.body?.fcmToken || req.body?.fcm_token || req.body?.token, 4096);
  if (!rawToken || rawToken.length < 20) {
    return res.status(400).json({ success: false, message: 'Valid fcmToken is required.' });
  }

  // Strictly bind token ownership to the authenticated caller
  const targetUserId = userSession?.userId || sanitizeText(req.body?.userId, 120);
  if (!targetUserId) {
    return res.status(400).json({ success: false, message: 'Authenticated userId not found.' });
  }

  const saved = await saveUserFcmTokenInSupabase(targetUserId, rawToken);
  if (!saved.ok) {
    return res.status(202).json({
      success: false,
      deferred: true,
      message: saved.error || 'Could not persist FCM token right now.'
    });
  }

  return res.json({ success: true, userId: targetUserId });
});

/**
 * POST /api/notify/new-load
 * Accepts: { loadId, pickupCity, dropCity, vehicleType, freightAmount }
 * Fetches fcm_token of all drivers from Supabase where fcm_token IS NOT NULL,
 * and sends a multicast push notification:
 *   Title: "Naya Load: [pickupCity] se [dropCity]"
 *   Body:  "[vehicleType] | ₹[freightAmount]"
 */
fcmRouter.post('/new-load', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden cross-site request.' });
  }

  const userSession = verifyUserTokenFromReq(req);
  const isAdmin = verifyAdminTokenFromReq(req);
  if (!userSession && !isAdmin) {
    return res.status(401).json({ success: false, message: 'Authentication required to broadcast new load alert.' });
  }
  if (!isAdmin && userSession && isPartnerRole(userSession.role)) {
    return res.status(403).json({ success: false, message: 'Only shippers or admins can broadcast new load alerts.' });
  }

  const loadId = sanitizeText(req.body?.loadId, 120);
  const pickupCity = sanitizeText(req.body?.pickupCity, 80);
  const dropCity = sanitizeText(req.body?.dropCity, 80);
  const vehicleType = sanitizeText(req.body?.vehicleType, 80) || 'Commercial Truck';
  const rawFreightAmount = req.body?.freightAmount;

  if (!loadId || !pickupCity || !dropCity) {
    return res.status(400).json({
      success: false,
      message: 'loadId, pickupCity, and dropCity are required.'
    });
  }

  const messaging = ensureFirebaseAdminInitialized();
  if (!messaging) {
    return res.status(202).json({
      success: false,
      configured: false,
      sentCount: 0,
      message: fcmInitError || 'Firebase Admin FCM credentials are not configured on the server yet.'
    });
  }

  try {
    const tokens = await getDriverFcmTokensFromSupabase();
    if (tokens.length === 0) {
      return res.json({
        success: true,
        configured: true,
        sentCount: 0,
        failureCount: 0,
        message: 'No drivers with active push tokens found.'
      });
    }

    const title = `Naya Load: ${pickupCity} se ${dropCity}`;
    const formattedAmount = formatFreightInr(rawFreightAmount);
    const body = `${vehicleType} | ₹${formattedAmount}`;

    let successCount = 0;
    let failureCount = 0;
    const staleTokens: string[] = [];

    for (let i = 0; i < tokens.length; i += FCM_MULTICAST_BATCH_SIZE) {
      const batchTokens = tokens.slice(i, i + FCM_MULTICAST_BATCH_SIZE);
      const response = await messaging.sendEachForMulticast({
        tokens: batchTokens,
        notification: {
          title,
          body
        },
        data: {
          type: 'new_load',
          loadId,
          pickupCity,
          dropCity,
          vehicleType,
          freightAmount: String(rawFreightAmount ?? ''),
          url: '/partner?view=find_loads'
        },
        webpush: {
          notification: {
            title,
            body,
            icon: '/pwa-192x192.png',
            badge: '/favicon-48x48.png',
            tag: `zuggi-load-${loadId}`,
            requireInteraction: true
          },
          fcmOptions: {
            link: '/partner?view=find_loads'
          }
        }
      });

      successCount += response.successCount;
      failureCount += response.failureCount;

      response.responses.forEach((resp: SendResponse, idx: number) => {
        if (!resp.success && resp.error?.code && STALE_TOKEN_ERROR_CODES.has(resp.error.code)) {
          staleTokens.push(batchTokens[idx]);
        }
      });
    }

    if (staleTokens.length > 0) {
      void clearStaleFcmTokensInSupabase(staleTokens);
    }

    return res.json({
      success: true,
      configured: true,
      totalTokens: tokens.length,
      sentCount: successCount,
      failureCount
    });
  } catch (err: any) {
    console.error('[FCM New Load Error]', err?.code || err?.message || 'fcm_multicast_error');
    return res.status(500).json({
      success: false,
      message: 'Failed to send driver load push notifications.'
    });
  }
});

/**
 * POST /api/notify/load-status
 * Accepts: { targetUserId, title, body, loadId }
 * Fetches fcm_token of targetUserId from Supabase and sends a push notification.
 */
fcmRouter.post('/load-status', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden cross-site request.' });
  }

  const userSession = verifyUserTokenFromReq(req);
  const isAdmin = verifyAdminTokenFromReq(req);
  if (!userSession && !isAdmin) {
    return res.status(401).json({ success: false, message: 'Authentication required to send status notification.' });
  }

  const targetUserId = sanitizeText(req.body?.targetUserId, 120);
  const title = sanitizeText(req.body?.title, 140);
  const body = sanitizeText(req.body?.body, 320);
  const loadId = sanitizeText(req.body?.loadId, 120);

  if (!targetUserId || !title || !body) {
    return res.status(400).json({
      success: false,
      message: 'targetUserId, title, and body are required.'
    });
  }

  // Prevent arbitrary cross-user push notifications from non-admin callers
  if (!isAdmin && userSession) {
    if (!loadId && targetUserId !== userSession.userId) {
      return res.status(403).json({
        success: false,
        message: 'A valid loadId is required to notify another participant.'
      });
    }
    if (loadId) {
      const existingLoad = await findSupabaseLoadById(loadId);
      if (existingLoad?.data) {
        const loadCustomerId = String(existingLoad.data.customerId || '');
        const callerIsShipper = loadCustomerId && loadCustomerId === userSession.userId;
        const targetIsShipper = loadCustomerId && loadCustomerId === targetUserId;
        const callerIsPartner = isPartnerRole(userSession.role);
        if (!callerIsShipper && !(callerIsPartner && targetIsShipper)) {
          return res.status(403).json({
            success: false,
            message: 'You are not authorized to send notifications for this load.'
          });
        }
      }
    }
  }

  const messaging = ensureFirebaseAdminInitialized();
  if (!messaging) {
    return res.status(202).json({
      success: false,
      configured: false,
      sent: false,
      message: fcmInitError || 'Firebase Admin FCM credentials are not configured on the server yet.'
    });
  }

  try {
    const token = await getUserFcmTokenFromSupabase(targetUserId);
    if (!token) {
      return res.json({
        success: true,
        configured: true,
        sent: false,
        message: 'Target user does not have a registered push notification token.'
      });
    }

    const messageId = await messaging.send({
      token,
      notification: {
        title,
        body
      },
      data: {
        type: 'load_status',
        loadId: loadId || '',
        targetUserId,
        url: '/'
      },
      webpush: {
        notification: {
          title,
          body,
          icon: '/pwa-192x192.png',
          badge: '/favicon-48x48.png',
          tag: loadId ? `zuggi-status-${loadId}` : 'zuggi-load-status'
        },
        fcmOptions: {
          link: '/'
        }
      }
    });

    return res.json({
      success: true,
      configured: true,
      sent: true,
      messageId
    });
  } catch (err: any) {
    if (err?.code && STALE_TOKEN_ERROR_CODES.has(err.code)) {
      const stale = await getUserFcmTokenFromSupabase(targetUserId);
      if (stale) void clearStaleFcmTokensInSupabase([stale]);
      return res.json({
        success: true,
        configured: true,
        sent: false,
        message: 'Expired push token cleared.'
      });
    }
    console.error('[FCM Load Status Error]', err?.code || err?.message || 'fcm_send_error');
    return res.status(500).json({
      success: false,
      message: 'Failed to send load status push notification.'
    });
  }
});
