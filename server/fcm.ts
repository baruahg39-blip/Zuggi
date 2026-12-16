/**
 * Zuggi Freight — Firebase Cloud Messaging (FCM) Web Push Service
 * - Uses `jose` + Web Crypto (RS256 service-account JWT -> Google OAuth2 token) +
 *   Firebase HTTP v1 REST API (`https://fcm.googleapis.com/v1/projects/{projectId}/messages:send`)
 *   so push notifications run natively on Cloudflare Workers and Node.js without firebase-admin/grpc/http2.
 * - Server-side environment variables:
 *   FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 * - POST /api/notify/register-token : Saves authenticated user's FCM token to Supabase (zuggi_users.fcm_token)
 * - POST /api/notify/new-load       : Multicast push notification to all drivers with a registered fcm_token
 * - POST /api/notify/load-status    : Direct push notification to a specific targetUserId (shipper/driver)
 */

import express from 'express';
import { importPKCS8, SignJWT } from 'jose';
import { createLazyRateLimiter } from './security.js';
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

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_OAUTH_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const FCM_CONCURRENCY_BATCH_SIZE = 20;

const STALE_FCM_ERROR_CODES = new Set([
  'UNREGISTERED',
  'INVALID_ARGUMENT',
  'NOT_FOUND',
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

interface FirebaseServiceAccountCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

interface CachedAccessToken {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
}

let cachedOAuthToken: CachedAccessToken | null = null;
let cachedPrivateKeyRef: { keyText: string; cryptoKey: CryptoKey } | null = null;

function getFirebaseCredentials(): FirebaseServiceAccountCredentials | null {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawPrivateKey = String(process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

export function isFcmConfigured(): boolean {
  return Boolean(getFirebaseCredentials());
}

async function getFirebaseOAuthAccessToken(creds: FirebaseServiceAccountCredentials): Promise<string> {
  const cacheKey = `${creds.projectId}:${creds.clientEmail}`;
  const nowMs = Date.now();

  if (
    cachedOAuthToken &&
    cachedOAuthToken.cacheKey === cacheKey &&
    cachedOAuthToken.expiresAtMs - 60_000 > nowMs
  ) {
    return cachedOAuthToken.accessToken;
  }

  let signingKey: CryptoKey;
  if (cachedPrivateKeyRef && cachedPrivateKeyRef.keyText === creds.privateKey) {
    signingKey = cachedPrivateKeyRef.cryptoKey;
  } else {
    signingKey = (await importPKCS8(creds.privateKey, 'RS256')) as CryptoKey;
    cachedPrivateKeyRef = { keyText: creds.privateKey, cryptoKey: signingKey };
  }

  const nowSec = Math.floor(nowMs / 1000);
  const assertion = await new SignJWT({ scope: FCM_OAUTH_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(creds.clientEmail)
    .setSubject(creds.clientEmail)
    .setAudience(GOOGLE_OAUTH_TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(signingKey);

  const formBody = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion
  });

  const tokenRes = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody.toString()
  });

  if (!tokenRes.ok) {
    throw new Error(`FCM OAuth token exchange failed (HTTP ${tokenRes.status}).`);
  }

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
  } | null;

  const accessToken = String(tokenJson?.access_token || '').trim();
  if (!accessToken) {
    throw new Error('FCM OAuth token exchange returned an empty access_token.');
  }

  const expiresInSec = Math.max(120, Number(tokenJson?.expires_in) || 3600);
  cachedOAuthToken = {
    cacheKey,
    accessToken,
    expiresAtMs: nowMs + expiresInSec * 1000
  };

  return accessToken;
}

interface FcmHttpV1SendResult {
  success: boolean;
  messageId?: string;
  errorCode?: string;
  isStaleToken?: boolean;
}

async function sendFcmV1Message(
  creds: FirebaseServiceAccountCredentials,
  accessToken: string,
  message: Record<string, unknown>
): Promise<FcmHttpV1SendResult> {
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/messages:send`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=utf-8'
    },
    body: JSON.stringify({ message })
  });

  const payload = (await response.json().catch(() => null)) as any;

  if (response.ok) {
    return {
      success: true,
      messageId: String(payload?.name || '')
    };
  }

  const details: any[] = Array.isArray(payload?.error?.details) ? payload.error.details : [];
  const fcmDetailCode = details
    .map((d) => String(d?.errorCode || '').trim())
    .find(Boolean);
  const statusCode = String(payload?.error?.status || '').trim();
  const errorCode = fcmDetailCode || statusCode || `HTTP_${response.status}`;
  const isStaleToken =
    STALE_FCM_ERROR_CODES.has(errorCode) ||
    response.status === 404 ||
    (fcmDetailCode === 'UNREGISTERED');

  return {
    success: false,
    errorCode,
    isStaleToken
  };
}

// Rate limiter to prevent push notification abuse (lazily initialized per request for Cloudflare Workers)
const notifyRateLimiter = createLazyRateLimiter({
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
 * and sends push notifications via Firebase HTTP v1 REST API:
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

  const creds = getFirebaseCredentials();
  if (!creds) {
    return res.status(202).json({
      success: false,
      configured: false,
      sentCount: 0,
      message: 'FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY not configured.'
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

    const accessToken = await getFirebaseOAuthAccessToken(creds);
    const title = `Naya Load: ${pickupCity} se ${dropCity}`;
    const formattedAmount = formatFreightInr(rawFreightAmount);
    const body = `${vehicleType} | ₹${formattedAmount}`;

    let successCount = 0;
    let failureCount = 0;
    const staleTokens: string[] = [];

    for (let i = 0; i < tokens.length; i += FCM_CONCURRENCY_BATCH_SIZE) {
      const batchTokens = tokens.slice(i, i + FCM_CONCURRENCY_BATCH_SIZE);
      const results = await Promise.all(
        batchTokens.map((token) =>
          sendFcmV1Message(creds, accessToken, {
            token,
            notification: { title, body },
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
              fcm_options: {
                link: '/partner?view=find_loads'
              }
            }
          }).catch(() => ({ success: false, errorCode: 'NETWORK_ERROR' } as FcmHttpV1SendResult))
        )
      );

      results.forEach((resp, idx) => {
        if (resp.success) {
          successCount += 1;
        } else {
          failureCount += 1;
          if (resp.isStaleToken) {
            staleTokens.push(batchTokens[idx]);
          }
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
 * Fetches fcm_token of targetUserId from Supabase and sends a push notification via FCM HTTP v1.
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

  const creds = getFirebaseCredentials();
  if (!creds) {
    return res.status(202).json({
      success: false,
      configured: false,
      sent: false,
      message: 'FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY not configured.'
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

    const accessToken = await getFirebaseOAuthAccessToken(creds);
    const sendResult = await sendFcmV1Message(creds, accessToken, {
      token,
      notification: { title, body },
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
        fcm_options: {
          link: '/'
        }
      }
    });

    if (!sendResult.success) {
      if (sendResult.isStaleToken) {
        void clearStaleFcmTokensInSupabase([token]);
        return res.json({
          success: true,
          configured: true,
          sent: false,
          message: 'Expired push token cleared.'
        });
      }
      console.error('[FCM Load Status Error]', sendResult.errorCode || 'fcm_send_error');
      return res.status(500).json({
        success: false,
        message: 'Failed to send load status push notification.'
      });
    }

    return res.json({
      success: true,
      configured: true,
      sent: true,
      messageId: sendResult.messageId || ''
    });
  } catch (err: any) {
    console.error('[FCM Load Status Error]', err?.code || err?.message || 'fcm_send_error');
    return res.status(500).json({
      success: false,
      message: 'Failed to send load status push notification.'
    });
  }
});
