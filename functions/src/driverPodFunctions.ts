import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import type { Request, Response } from 'express';
import {
  buildDriverPodPublicTripView,
  buildDriverShareUrl,
  buildWhatsAppFreeformImagePayload,
  buildWhatsAppPodCaption,
  buildWhatsAppTemplateImagePayload,
  determineWhatsAppDeliveryStrategy,
  DRIVER_POD_DEFAULT_EXPIRY_DAYS,
  DRIVER_POD_MAX_EXPIRY_DAYS,
  extractWhatsAppConfig,
  formatWhatsAppRecipient,
  generateSecureToken,
  getTokenHint,
  hashDriverToken,
  isCustomerServiceWindowOpen,
  isDriverLinkUsable,
  isTokenFormatValid,
  isWindowClosedErrorCode,
  maskWhatsAppNumber,
  normalizeDriverAppBaseUrl,
  normalizeWhatsAppWebhookStatus,
  timingSafeStringEqual,
  validateDriverPodPhotos,
  verifyWhatsAppWebhookSignature,
  type DriverLinkRecord,
  type ValidatedPhoto,
  type WhatsAppCloudConfig,
  type WhatsAppDeliveryMode,
  type WhatsAppDeliveryStatus,
} from './driverPodLogic';
import { extractMillis, INITIAL_ADMIN_UID } from './reminderLogic';

const REGION = 'asia-south1';
const DEFAULT_APP_BASE_URL =
  process.env.DRIVER_POD_APP_BASE_URL || 'https://drcpod.web.app';
// Permanent company receiving WhatsApp number (separate from WHATSAPP_PHONE_NUMBER_ID sender).
const DEFAULT_WHATSAPP_RECIPIENT_NUMBER = '919394001837';

// Sensitive Meta credentials managed strictly via Firebase Secret Manager (never committed to GitHub)
const WA_ACCESS_TOKEN_SECRET = defineSecret('WHATSAPP_ACCESS_TOKEN');
const WA_WEBHOOK_VERIFY_TOKEN_SECRET = defineSecret('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
const WA_APP_SECRET = defineSecret('WHATSAPP_APP_SECRET');

function readSecretSafe(secret: ReturnType<typeof defineSecret>, envFallbackKey: string): string {
  try {
    const val = secret.value();
    if (typeof val === 'string' && val.trim()) return val.trim();
  } catch {
    // Secret not bound in local unit/dev runtime; fall back to process.env if supplied securely
  }
  return (process.env[envFallbackKey] || '').trim();
}

function getRuntimeWhatsAppConfig(): WhatsAppCloudConfig {
  return extractWhatsAppConfig({
    WHATSAPP_ACCESS_TOKEN: readSecretSafe(WA_ACCESS_TOKEN_SECRET, 'WHATSAPP_ACCESS_TOKEN'),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: readSecretSafe(
      WA_WEBHOOK_VERIFY_TOKEN_SECRET,
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN'
    ),
    WHATSAPP_APP_SECRET: readSecretSafe(WA_APP_SECRET, 'WHATSAPP_APP_SECRET'),
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_RECIPIENT_NUMBER:
      process.env.WHATSAPP_RECIPIENT_NUMBER || DEFAULT_WHATSAPP_RECIPIENT_NUMBER,
    WHATSAPP_API_VERSION: process.env.WHATSAPP_API_VERSION,
    WHATSAPP_TEMPLATE_NAME: process.env.WHATSAPP_TEMPLATE_NAME,
    WHATSAPP_TEMPLATE_LANGUAGE: process.env.WHATSAPP_TEMPLATE_LANGUAGE,
  });
}

function getAllowedOrigins(): string[] {
  return (process.env.DRIVER_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Applies origin-validated CORS headers (no wildcard on admin-authenticated routes). */
function applyCors(req: Request, res: Response, allowPublicTokenRoute: boolean): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const allowlist = getAllowedOrigins();

  if (origin) {
    let originAllowed = false;
    try {
      const parsed = new URL(origin);
      const isLocal =
        parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      const isKnownHost =
        parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.web.app') ||
        parsed.hostname.endsWith('.firebaseapp.com');
      originAllowed =
        allowlist.includes(origin) ||
        isLocal ||
        isKnownHost ||
        (allowPublicTokenRoute && allowlist.length === 0 && parsed.protocol === 'https:');
    } catch {
      originAllowed = false;
    }

    if (originAllowed) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
    }
  }

  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return true;
  }
  return false;
}

type AdminAuthResult =
  | { ok: true; decoded: admin.auth.DecodedIdToken }
  | { ok: false; status: 401 | 403; error: string };

async function verifyAdminBearer(req: Request): Promise<AdminAuthResult> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Admin authentication token.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: 'Empty Admin authentication token.' };
  }
  let decoded: admin.auth.DecodedIdToken;
  try {
    decoded = await admin.auth().verifyIdToken(idToken, true);
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Admin session expired or invalid. Please sign out and sign in again.',
    };
  }
  if (decoded.uid !== INITIAL_ADMIN_UID) {
    return {
      ok: false,
      status: 403,
      error: 'Access denied. Only the authorized Admin account can manage driver links.',
    };
  }
  return { ok: true, decoded };
}

function linkDocToRecord(data: FirebaseFirestore.DocumentData): DriverLinkRecord {
  return {
    tripId: String(data.tripId || ''),
    lrNumber: String(data.lrNumber || ''),
    tokenHash: String(data.tokenHash || ''),
    tokenHint: typeof data.tokenHint === 'string' ? data.tokenHint : undefined,
    status:
      data.status === 'submitted' ||
      data.status === 'revoked' ||
      data.status === 'processing'
        ? data.status
        : 'active',
    revoked: Boolean(data.revoked),
    expiresAtMs: extractMillis(data.expiresAt) ?? 0,
    submittedAtMs: extractMillis(data.submittedAt),
    processingStartedAtMs: extractMillis(data.processingStartedAt),
  };
}

async function getOwnerDisplayName(ownerUid: string): Promise<string> {
  if (!ownerUid) return 'Transport Owner';
  const ownerSnap = await admin.firestore().collection('users').doc(ownerUid).get();
  if (!ownerSnap.exists) return 'Transport Owner';
  const d = ownerSnap.data() || {};
  const company = typeof d.companyName === 'string' ? d.companyName.trim() : '';
  const name = typeof d.name === 'string' ? d.name.trim() : '';
  return company || name || 'Transport Owner';
}

interface WhatsAppSendError extends Error {
  metaErrorCode?: number;
  httpStatus?: number;
}

/**
 * Uploads raw image binary directly to Meta WhatsApp Business Platform Cloud API (v27.0).
 * No Cloudflare R2, Firebase Storage, or external paid storage service is used.
 */
async function uploadImageToWhatsAppMedia(
  config: WhatsAppCloudConfig,
  photo: ValidatedPhoto
): Promise<string> {
  const endpoint = `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(
    config.phoneNumberId
  )}/media`;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', photo.mimeType);
  const blob = new Blob([new Uint8Array(photo.buffer)], { type: photo.mimeType });
  form.append('file', blob, photo.fileName);

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
    body: form,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string; code?: number };
  };

  if (!response.ok || typeof payload.id !== 'string' || !payload.id) {
    const err = new Error(
      `WhatsApp media upload failed: ${payload.error?.message || `HTTP ${response.status}`}`
    ) as WhatsAppSendError;
    err.metaErrorCode = payload.error?.code;
    err.httpStatus = response.status;
    throw err;
  }

  return payload.id;
}

/** Sends a WhatsApp Cloud API v27.0 payload (free-form image OR approved template with image header). */
async function postWhatsAppMessagePayload(
  config: WhatsAppCloudConfig,
  messagePayload: Record<string, unknown>
): Promise<string> {
  const endpoint = `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(
    config.phoneNumberId
  )}/messages`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messagePayload),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };

  const wamid = payload.messages?.[0]?.id;
  if (!response.ok || typeof wamid !== 'string' || !wamid) {
    const err = new Error(
      `WhatsApp message send failed: ${payload.error?.message || `HTTP ${response.status}`}`
    ) as WhatsAppSendError;
    err.metaErrorCode = payload.error?.code;
    err.httpStatus = response.status;
    throw err;
  }

  return wamid;
}

/**
 * Dispatches one image using Meta's 24-hour window rules:
 * - Free-form image message when window is open
 * - Automatic fallback to approved image-header template if error 131047 occurs
 * - Approved image-header template directly when window is closed
 */
async function dispatchPodImageWithPolicy(input: {
  config: WhatsAppCloudConfig;
  initialMode: WhatsAppDeliveryMode;
  mediaId: string;
  sideLabel: 'Front POD' | 'Back POD' | 'Docket Photo';
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
}): Promise<{ wamid: string; usedMode: WhatsAppDeliveryMode }> {
  const sendAsTemplate = async (): Promise<{ wamid: string; usedMode: WhatsAppDeliveryMode }> => {
    const payload = buildWhatsAppTemplateImagePayload({
      recipientNumber: input.config.recipientNumber,
      templateName: input.config.templateName,
      templateLanguage: input.config.templateLanguage,
      mediaId: input.mediaId,
      sideLabel: input.sideLabel,
      tripNumber: input.tripNumber,
      ownerName: input.ownerName,
      vehicleNumber: input.vehicleNumber,
      routeFrom: input.routeFrom,
      routeTo: input.routeTo,
    });
    const wamid = await postWhatsAppMessagePayload(input.config, payload);
    return { wamid, usedMode: 'template_image' };
  };

  if (input.initialMode === 'template_image') {
    return sendAsTemplate();
  }

  try {
    const caption = buildWhatsAppPodCaption({
      side: input.sideLabel,
      tripNumber: input.tripNumber,
      ownerName: input.ownerName,
      vehicleNumber: input.vehicleNumber,
      routeFrom: input.routeFrom,
      routeTo: input.routeTo,
    });
    const payload = buildWhatsAppFreeformImagePayload(
      input.config.recipientNumber,
      input.mediaId,
      caption
    );
    const wamid = await postWhatsAppMessagePayload(input.config, payload);
    return { wamid, usedMode: 'freeform_image' };
  } catch (err) {
    const waErr = err as WhatsAppSendError;
    if (isWindowClosedErrorCode(waErr.metaErrorCode) && input.config.templateConfigured) {
      logger.warn('24h customer service window closed (131047); retrying with approved template.');
      return sendAsTemplate();
    }
    throw err;
  }
}

/**
 * Admin-only: Generates (or rotates) a unique, secure, trip-specific driver POD upload link.
 * Stores ONLY the SHA-256 token hash in server-only collection `driverPodLinks/{tripId}`.
 */
export const createDriverPodLink = onRequest(
  {
    region: REGION,
    memory: '256MiB',
    invoker: 'public',
    cors: false,
    secrets: [WA_ACCESS_TOKEN_SECRET],
  },
  async (req, res) => {
    if (applyCors(req, res, false)) return;
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const authResult = await verifyAdminBearer(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const decoded = authResult.decoded;

    const body = (req.body || {}) as {
      tripId?: unknown;
      appBaseUrl?: unknown;
      expiresInDays?: unknown;
    };
    const tripId = typeof body.tripId === 'string' ? body.tripId.trim() : '';
    if (!tripId || !/^[a-zA-Z0-9_-]{1,128}$/.test(tripId)) {
      res.status(400).json({ error: 'Valid tripId is required.' });
      return;
    }

    const db = admin.firestore();
    const tripSnap = await db.collection('trips').doc(tripId).get();
    if (!tripSnap.exists) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const tripData = tripSnap.data() || {};
    const ownerName = await getOwnerDisplayName(String(tripData.ownerUid || ''));

    const requestedDays =
      typeof body.expiresInDays === 'number' && Number.isFinite(body.expiresInDays)
        ? Math.round(body.expiresInDays)
        : DRIVER_POD_DEFAULT_EXPIRY_DAYS;
    const expiryDays = Math.min(Math.max(1, requestedDays), DRIVER_POD_MAX_EXPIRY_DAYS);

    const rawToken = generateSecureToken();
    const tokenHash = hashDriverToken(rawToken);
    const tokenHint = getTokenHint(rawToken);
    const expiresAtMs = Date.now() + expiryDays * 24 * 60 * 60 * 1000;
    const expiresAt = admin.firestore.Timestamp.fromMillis(expiresAtMs);

    // Always mint links using the canonical server-configured domain (https://drcpod.web.app by default).
    const baseUrl = normalizeDriverAppBaseUrl(
      DEFAULT_APP_BASE_URL,
      'https://drcpod.web.app'
    );
    const shareUrl = buildDriverShareUrl(baseUrl, rawToken);

    await db.collection('driverPodLinks').doc(tripId).set({
      tripId,
      lrNumber: String(tripData.lrNumber || ''),
      tokenHash,
      tokenHint,
      status: 'active',
      revoked: false,
      expiresAt,
      expiryDays,
      createdBy: decoded.uid,
      submittedAt: null,
      revokedAt: null,
      processingStartedAt: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const waConfig = getRuntimeWhatsAppConfig();
    if (waConfig.apiVersionWarning) {
      logger.warn(waConfig.apiVersionWarning);
    }

    res.status(200).json({
      ok: true,
      tripId,
      tripNumber: String(tripData.lrNumber || ''),
      ownerName,
      vehicleNumber: String(tripData.vehicleNumber || ''),
      routeFrom: String(tripData.routeFrom || ''),
      routeTo: String(tripData.routeTo || ''),
      linkUrl: shareUrl,
      tokenHint,
      expiresAtMs,
      whatsappConfigured: waConfig.configured,
      whatsappTemplateConfigured: waConfig.templateConfigured,
      whatsappApiVersion: waConfig.apiVersion,
    });
  }
);

/**
 * Admin-only: Immediately revokes the active driver POD upload link for a trip.
 */
export const revokeDriverPodLink = onRequest(
  { region: REGION, memory: '256MiB', invoker: 'public', cors: false },
  async (req, res) => {
    if (applyCors(req, res, false)) return;
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const authResult = await verifyAdminBearer(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const decoded = authResult.decoded;

    const tripId = typeof req.body?.tripId === 'string' ? req.body.tripId.trim() : '';
    if (!tripId || !/^[a-zA-Z0-9_-]{1,128}$/.test(tripId)) {
      res.status(400).json({ error: 'Valid tripId is required.' });
      return;
    }

    const linkRef = admin.firestore().collection('driverPodLinks').doc(tripId);
    const existing = await linkRef.get();
    if (!existing.exists) {
      res.status(404).json({ error: 'No active link found for this trip.' });
      return;
    }

    await linkRef.update({
      revoked: true,
      status: 'revoked',
      revokedAt: admin.firestore.FieldValue.serverTimestamp(),
      revokedBy: decoded.uid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    res.status(200).json({ ok: true, tripId, status: 'revoked' });
  }
);

/**
 * Public (token-gated): Returns strictly non-financial details for the single assigned trip.
 */
export const getDriverPodTrip = onRequest(
  {
    region: REGION,
    memory: '256MiB',
    invoker: 'public',
    cors: false,
    secrets: [WA_ACCESS_TOKEN_SECRET],
  },
  async (req, res) => {
    if (applyCors(req, res, true)) return;
    if (req.method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const rawToken = req.query?.token;
    if (!isTokenFormatValid(rawToken)) {
      res.status(400).json({
        code: 'INVALID_TOKEN',
        error: 'This POD upload link is invalid or malformed.',
      });
      return;
    }

    const db = admin.firestore();
    const tokenHash = hashDriverToken(rawToken);
    const querySnap = await db
      .collection('driverPodLinks')
      .where('tokenHash', '==', tokenHash)
      .limit(1)
      .get();

    if (querySnap.empty) {
      res.status(404).json({
        code: 'INVALID_TOKEN',
        error: 'This POD upload link is invalid or has been replaced.',
      });
      return;
    }

    const link = linkDocToRecord(querySnap.docs[0].data());
    if (!timingSafeStringEqual(link.tokenHash, tokenHash)) {
      res.status(404).json({
        code: 'INVALID_TOKEN',
        error: 'This POD upload link is invalid.',
      });
      return;
    }

    const check = isDriverLinkUsable(link, Date.now());
    if (!check.usable && check.reason !== 'already_submitted') {
      const httpStatus = check.reason === 'expired' || check.reason === 'revoked' ? 410 : 409;
      res.status(httpStatus).json({
        code: check.reason.toUpperCase(),
        error: check.message,
      });
      return;
    }

    const tripSnap = await db.collection('trips').doc(link.tripId).get();
    if (!tripSnap.exists) {
      res.status(404).json({
        code: 'TRIP_NOT_FOUND',
        error: 'The assigned trip could not be found.',
      });
      return;
    }

    const tripData = tripSnap.data() || {};
    const ownerName = await getOwnerDisplayName(String(tripData.ownerUid || ''));
    const waConfig = getRuntimeWhatsAppConfig();

    const rawWaStatus = tripData.whatsappDeliveryStatus;
    const whatsappDeliveryStatus: WhatsAppDeliveryStatus | undefined =
      rawWaStatus === 'sent' ||
      rawWaStatus === 'delivered' ||
      rawWaStatus === 'read' ||
      rawWaStatus === 'failed' ||
      rawWaStatus === 'retry_pending'
        ? rawWaStatus
        : undefined;

    const view = buildDriverPodPublicTripView({
      lrNumber: String(tripData.lrNumber || link.lrNumber || ''),
      ownerName,
      vehicleNumber: String(tripData.vehicleNumber || ''),
      routeFrom: String(tripData.routeFrom || ''),
      routeTo: String(tripData.routeTo || ''),
      alreadySubmitted: link.status === 'submitted' || tripData.podSubmissionStatus === 'Submitted',
      hasDocketPhoto: Boolean(tripData.hasDocketPhoto),
      submittedAtMs:
        link.submittedAtMs ?? extractMillis(tripData.podSubmittedAt) ?? null,
      whatsappDeliveryStatus,
      expiresAtMs: link.expiresAtMs,
      whatsappConfigured: waConfig.configured,
      whatsappTemplateConfigured: waConfig.templateConfigured,
    });

    res.status(200).json({ ok: true, trip: view });
  }
);

/**
 * Public (token-gated): Validates mandatory Front & Back POD photos plus optional Docket Photo,
 * checks Meta's 24-hour customer service window (falling back to approved image-header template),
 * delivers ALL submitted photo files via Meta WhatsApp Cloud API v27.0, and ONLY after confirmed
 * Meta acceptance marks the trip as Submitted by Driver (with status 'sent', never falsely 'delivered').
 */
export const submitDriverPod = onRequest(
  {
    region: REGION,
    memory: '512MiB',
    timeoutSeconds: 60,
    invoker: 'public',
    cors: false,
    secrets: [WA_ACCESS_TOKEN_SECRET],
  },
  async (req, res) => {
    if (applyCors(req, res, true)) return;
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const body = (req.body || {}) as {
      token?: unknown;
      front?: { base64?: unknown; mimeType?: unknown; fileName?: unknown };
      back?: { base64?: unknown; mimeType?: unknown; fileName?: unknown };
      docket?: { base64?: unknown; mimeType?: unknown; fileName?: unknown } | null;
    };

    if (!isTokenFormatValid(body.token)) {
      res.status(400).json({
        code: 'INVALID_TOKEN',
        error: 'This POD upload link is invalid or malformed.',
      });
      return;
    }

    // 1. Enforce mandatory WhatsApp Cloud API config before touching Firestore state
    const waConfig = getRuntimeWhatsAppConfig();
    if (waConfig.apiVersionWarning) {
      logger.warn(waConfig.apiVersionWarning);
    }
    if (!waConfig.configured) {
      res.status(503).json({
        code: 'WHATSAPP_NOT_CONFIGURED',
        error:
          'WhatsApp Business Cloud API is not configured on the server yet. Submission was NOT saved because confirmed WhatsApp delivery is required.',
        missingConfig: waConfig.missing,
      });
      return;
    }

    const db = admin.firestore();
    const nowMs = Date.now();

    // 2. Check Meta 24-hour customer service window vs. approved template configuration
    const windowRef = db.collection('whatsappServiceWindows').doc(waConfig.recipientNumber);
    const windowSnap = await windowRef.get();
    const lastInboundAtMs = windowSnap.exists
      ? extractMillis(windowSnap.data()?.lastInboundAt)
      : null;
    const windowOpen = isCustomerServiceWindowOpen(lastInboundAtMs, nowMs);
    const strategy = determineWhatsAppDeliveryStrategy(windowOpen, waConfig.templateConfigured);

    if (strategy.mode === 'blocked') {
      res.status(503).json({
        code: 'WHATSAPP_WINDOW_CLOSED_NO_TEMPLATE',
        error:
          'The 24-hour WhatsApp customer service window is closed and no approved Meta image-header template is configured. Submission was NOT saved. Ask office staff to message the WhatsApp Business number or configure WHATSAPP_TEMPLATE_NAME.',
      });
      return;
    }

    // 3. Validate mandatory Front + Back POD photos and optional Docket Photo
    // When sending via template header, Meta requires JPEG or PNG (not WebP).
    const photoCheck = validateDriverPodPhotos(body.front, body.back, body.docket, {
      requireJpegOrPngForTemplate: strategy.mode === 'template_image',
    });
    if (!photoCheck.ok || !photoCheck.front || !photoCheck.back) {
      res.status(400).json({
        code: 'INVALID_PHOTOS',
        error: photoCheck.error || 'Both Front POD and Back POD photos are required.',
      });
      return;
    }

    const tokenHash = hashDriverToken(body.token);
    const linkQuery = await db
      .collection('driverPodLinks')
      .where('tokenHash', '==', tokenHash)
      .limit(1)
      .get();

    if (linkQuery.empty) {
      res.status(404).json({
        code: 'INVALID_TOKEN',
        error: 'This POD upload link is invalid or has been replaced.',
      });
      return;
    }

    const linkRef = linkQuery.docs[0].ref;
    const tripId = linkQuery.docs[0].id;

    // 4. Atomically verify token state & acquire processing lock to prevent duplicate submissions
    let lockResult:
      | { ok: true; tripData: FirebaseFirestore.DocumentData }
      | { ok: false; status: number; code: string; error: string };

    try {
      lockResult = await db.runTransaction(async (tx) => {
        const freshLinkSnap = await tx.get(linkRef);
        if (!freshLinkSnap.exists) {
          return {
            ok: false as const,
            status: 404,
            code: 'INVALID_TOKEN',
            error: 'This POD upload link is invalid.',
          };
        }
        const freshLink = linkDocToRecord(freshLinkSnap.data() || {});
        if (!timingSafeStringEqual(freshLink.tokenHash, tokenHash)) {
          return {
            ok: false as const,
            status: 404,
            code: 'INVALID_TOKEN',
            error: 'This POD upload link is invalid.',
          };
        }

        const check = isDriverLinkUsable(freshLink, nowMs);
        if (!check.usable) {
          return {
            ok: false as const,
            status: check.reason === 'expired' || check.reason === 'revoked' ? 410 : 409,
            code: check.reason.toUpperCase(),
            error: check.message,
          };
        }

        const tripRef = db.collection('trips').doc(tripId);
        const tripSnap = await tx.get(tripRef);
        if (!tripSnap.exists) {
          return {
            ok: false as const,
            status: 404,
            code: 'TRIP_NOT_FOUND',
            error: 'The assigned trip could not be found.',
          };
        }

        const tripData = tripSnap.data() || {};
        if (tripData.podSubmissionStatus === 'Submitted') {
          return {
            ok: false as const,
            status: 409,
            code: 'ALREADY_SUBMITTED',
            error: 'POD for this trip has already been submitted.',
          };
        }

        tx.update(linkRef, {
          status: 'processing',
          processingStartedAt: admin.firestore.Timestamp.fromMillis(nowMs),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        return { ok: true as const, tripData };
      });
    } catch (err) {
      logger.error('Failed to lock driver POD submission transaction.', err);
      res.status(500).json({ error: 'Could not start submission. Please try again.' });
      return;
    }

    if (!lockResult.ok) {
      res.status(lockResult.status).json({
        code: lockResult.code,
        error: lockResult.error,
      });
      return;
    }

    const tripData = lockResult.tripData;
    const ownerName = await getOwnerDisplayName(String(tripData.ownerUid || ''));
    const tripNumber = String(tripData.lrNumber || '');
    const vehicleNumber = String(tripData.vehicleNumber || '');
    const routeFrom = String(tripData.routeFrom || '');
    const routeTo = String(tripData.routeTo || '');

    // 5. Upload & send mandatory Front + Back POD plus optional Docket Photo via Meta Cloud API v27.0
    let frontMediaId = '';
    let backMediaId = '';
    let docketMediaId = '';
    let frontWamid = '';
    let backWamid = '';
    let docketWamid = '';
    let usedMode: WhatsAppDeliveryMode = strategy.mode;

    try {
      frontMediaId = await uploadImageToWhatsAppMedia(waConfig, photoCheck.front);
      backMediaId = await uploadImageToWhatsAppMedia(waConfig, photoCheck.back);
      if (photoCheck.docket) {
        docketMediaId = await uploadImageToWhatsAppMedia(waConfig, photoCheck.docket);
      }

      const frontDispatch = await dispatchPodImageWithPolicy({
        config: waConfig,
        initialMode: usedMode,
        mediaId: frontMediaId,
        sideLabel: 'Front POD',
        tripNumber,
        ownerName,
        vehicleNumber,
        routeFrom,
        routeTo,
      });
      frontWamid = frontDispatch.wamid;
      usedMode = frontDispatch.usedMode;

      const backDispatch = await dispatchPodImageWithPolicy({
        config: waConfig,
        initialMode: usedMode,
        mediaId: backMediaId,
        sideLabel: 'Back POD',
        tripNumber,
        ownerName,
        vehicleNumber,
        routeFrom,
        routeTo,
      });
      backWamid = backDispatch.wamid;
      usedMode = backDispatch.usedMode;

      if (photoCheck.docket && docketMediaId) {
        const docketDispatch = await dispatchPodImageWithPolicy({
          config: waConfig,
          initialMode: usedMode,
          mediaId: docketMediaId,
          sideLabel: 'Docket Photo',
          tripNumber,
          ownerName,
          vehicleNumber,
          routeFrom,
          routeTo,
        });
        docketWamid = docketDispatch.wamid;
        usedMode = docketDispatch.usedMode;
      }
    } catch (waError) {
      const errObj = waError as WhatsAppSendError;
      const errCode = isWindowClosedErrorCode(errObj.metaErrorCode)
        ? 'WHATSAPP_WINDOW_CLOSED_NO_TEMPLATE'
        : 'WHATSAPP_DELIVERY_FAILED';

      logger.error('WhatsApp Cloud API delivery failed; recording retry_pending and releasing lock.', {
        tripId,
        metaErrorCode: errObj.metaErrorCode,
        error: errObj.message,
      });

      const tripRef = db.collection('trips').doc(tripId);
      await Promise.allSettled([
        linkRef.update({
          status: 'active',
          processingStartedAt: null,
          lastFailureReason: errCode,
          lastWhatsAppStatus: 'retry_pending',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }),
        tripRef.update({
          whatsappDeliveryStatus: 'retry_pending',
          whatsappLastErrorCode: errObj.metaErrorCode ?? null,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }),
      ]);

      res.status(502).json({
        code: errCode,
        whatsappDeliveryStatus: 'retry_pending',
        error:
          errCode === 'WHATSAPP_WINDOW_CLOSED_NO_TEMPLATE'
            ? 'WhatsApp rejected free-form delivery (24-hour customer service window closed) and no approved template was available. Status set to Retry Pending; submission was NOT marked complete.'
            : 'Could not confirm delivery of POD photos to WhatsApp. Status set to Retry Pending; submission was NOT marked complete. Please try again.',
      });
      return;
    }

    // 6. Commit submission atomically ONLY after Meta accepts ALL submitted photo messages.
    // Status is recorded honestly as 'sent' until Meta webhook confirms 'delivered' / 'read' / 'failed'.
    const submissionRef = db.collection('driverPodSubmissions').doc();
    const tripRef = db.collection('trips').doc(tripId);
    const notifRef = db.collection('notifications').doc(`driver-pod_${tripId}`);
    const submittedAtMs = Date.now();
    const submittedTs = admin.firestore.Timestamp.fromMillis(submittedAtMs);
    const hasDocketPhoto = Boolean(photoCheck.docket && docketMediaId && docketWamid);
    const allMessageIds = hasDocketPhoto
      ? [frontWamid, backWamid, docketWamid]
      : [frontWamid, backWamid];

    await db.runTransaction(async (tx) => {
      const submissionDoc: Record<string, unknown> = {
        tripId,
        lrNumber: tripNumber,
        ownerName,
        vehicleNumber,
        routeFrom,
        routeTo,
        linkTokenHash: tokenHash,
        submittedBy: 'Driver',
        submittedAt: admin.firestore.FieldValue.serverTimestamp(),
        hasDocketPhoto,
        frontMeta: {
          mimeType: photoCheck.front!.mimeType,
          sizeBytes: photoCheck.front!.sizeBytes,
          whatsappMediaId: frontMediaId,
          whatsappMessageId: frontWamid,
        },
        backMeta: {
          mimeType: photoCheck.back!.mimeType,
          sizeBytes: photoCheck.back!.sizeBytes,
          whatsappMediaId: backMediaId,
          whatsappMessageId: backWamid,
        },
        whatsappApiVersion: waConfig.apiVersion,
        whatsappDeliveryMode: usedMode,
        whatsappRecipientMasked: maskWhatsAppNumber(waConfig.recipientNumber),
        whatsappDeliveryStatus: 'sent',
        whatsappMessageIds: allMessageIds,
        whatsappConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      if (hasDocketPhoto && photoCheck.docket) {
        submissionDoc.docketMeta = {
          mimeType: photoCheck.docket.mimeType,
          sizeBytes: photoCheck.docket.sizeBytes,
          whatsappMediaId: docketMediaId,
          whatsappMessageId: docketWamid,
        };
      }

      tx.set(submissionRef, submissionDoc);

      tx.update(linkRef, {
        status: 'submitted',
        submittedAt: submittedTs,
        submittedBy: 'Driver',
        hasDocketPhoto,
        submissionId: submissionRef.id,
        lastWhatsAppStatus: 'sent',
        processingStartedAt: null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Intentionally preserves `podStatus` and `adminConfirmedPhysicalPod` so the
      // Final Balance payment gate and daily physical POD reminders remain strictly enforced.
      tx.update(tripRef, {
        podSubmissionStatus: 'Submitted',
        podSubmittedBy: 'Driver',
        podSubmittedAt: admin.firestore.FieldValue.serverTimestamp(),
        podSubmissionChannel: 'driver_link',
        hasDocketPhoto,
        whatsappDeliveryStatus: 'sent',
        whatsappDeliveryMode: usedMode,
        whatsappConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
        whatsappLastErrorCode: null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.set(notifRef, {
        id: `driver-pod_${tripId}`,
        recipientRole: 'admin',
        recipientUid: INITIAL_ADMIN_UID,
        title: `POD Submitted by Driver (${tripNumber})`,
        body: `${vehicleNumber} (${routeFrom} → ${routeTo}) Front & Back POD${
          hasDocketPhoto ? ' + Docket Photo' : ''
        } submitted via Driver link. WhatsApp status: Sent.`,
        severity: 'success',
        category: 'pod_submitted',
        targetNav: 'trips',
        tripId,
        ownerUid: String(tripData.ownerUid || ''),
        url: `/?nav=trip_details&tripId=${encodeURIComponent(tripId)}`,
        tag: `driver-pod-${tripId}`,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    res.status(200).json({
      ok: true,
      tripNumber,
      submittedBy: 'Driver',
      submittedAtMs,
      hasDocketPhoto,
      whatsappApiVersion: waConfig.apiVersion,
      whatsappDeliveryMode: usedMode,
      whatsappDeliveryStatus: 'sent',
      whatsappMessageIds: {
        front: frontWamid,
        back: backWamid,
        ...(hasDocketPhoto ? { docket: docketWamid } : {}),
      },
    });
  }
);

/**
 * Meta WhatsApp Business Platform Webhook endpoint (Graph API v27.0):
 * - GET: hub challenge verification
 * - POST: HMAC-SHA256 verified callbacks updating:
 *   1. Outbound delivery statuses (`sent`, `delivered`, `read`, `failed` + error details)
 *   2. Inbound company messages tracking the active 24-hour customer service window
 */
export const driverPodWhatsAppWebhook = onRequest(
  {
    region: REGION,
    memory: '256MiB',
    invoker: 'public',
    cors: false,
    secrets: [WA_WEBHOOK_VERIFY_TOKEN_SECRET, WA_APP_SECRET],
  },
  async (req, res) => {
    const waConfig = getRuntimeWhatsAppConfig();

    // Verification handshake (GET)
    if (req.method === 'GET') {
      const mode = String(req.query?.['hub.mode'] || '');
      const token = String(req.query?.['hub.verify_token'] || '');
      const challenge = String(req.query?.['hub.challenge'] || '');
      if (
        mode === 'subscribe' &&
        waConfig.webhookVerifyToken &&
        timingSafeStringEqual(token, waConfig.webhookVerifyToken)
      ) {
        res.status(200).send(challenge);
        return;
      }
      res.status(403).send('Forbidden');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    // Verify Meta X-Hub-Signature-256 HMAC signature before trusting any callback
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const sigHeader =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;

    if (!waConfig.appSecret || !rawBody || !verifyWhatsAppWebhookSignature(rawBody, sigHeader, waConfig.appSecret)) {
      res.status(401).send('Invalid signature');
      return;
    }

    const payload = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            messages?: Array<{ from?: string; timestamp?: string }>;
            statuses?: Array<{
              id?: string;
              status?: string;
              errors?: Array<{ code?: number; title?: string }>;
            }>;
          };
        }>;
      }>;
    };

    const db = admin.firestore();

    // 1. Track inbound messages to maintain accurate 24-hour customer service window timestamps
    const inboundMessages =
      payload?.entry?.flatMap((e) =>
        (e.changes || []).flatMap((c) => c.value?.messages || [])
      ) || [];

    for (const msg of inboundMessages) {
      const fromDigits = msg.from ? formatWhatsAppRecipient(msg.from) : '';
      if (!fromDigits) continue;
      const unixSec = Number(msg.timestamp);
      const inboundMs = Number.isFinite(unixSec) && unixSec > 0 ? unixSec * 1000 : Date.now();
      await db.collection('whatsappServiceWindows').doc(fromDigits).set(
        {
          phoneMasked: maskWhatsAppNumber(fromDigits),
          lastInboundAt: admin.firestore.Timestamp.fromMillis(inboundMs),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    // 2. Process outbound delivery receipts (`sent`, `delivered`, `read`, `failed`)
    const statuses =
      payload?.entry?.flatMap((e) =>
        (e.changes || []).flatMap((c) => c.value?.statuses || [])
      ) || [];

    for (const item of statuses) {
      const wamid = item.id;
      const normalizedStatus = normalizeWhatsAppWebhookStatus(item.status);
      if (!wamid || !normalizedStatus) continue;

      const subSnap = await db
        .collection('driverPodSubmissions')
        .where('whatsappMessageIds', 'array-contains', wamid)
        .limit(1)
        .get();

      if (subSnap.empty) continue;
      const subDoc = subSnap.docs[0];
      const tripId = String(subDoc.get('tripId') || '');
      const firstError = item.errors?.[0];

      const subUpdate: Record<string, unknown> = {
        whatsappDeliveryStatus: normalizedStatus,
        whatsappStatusUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (normalizedStatus === 'failed' && firstError) {
        subUpdate.whatsappErrorCode = firstError.code ?? null;
        subUpdate.whatsappErrorMessage = firstError.title ?? 'Delivery failed';
      }
      await subDoc.ref.update(subUpdate);

      if (tripId) {
        const tripUpdate: Record<string, unknown> = {
          whatsappDeliveryStatus: normalizedStatus,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        if (normalizedStatus === 'failed' && firstError) {
          tripUpdate.whatsappLastErrorCode = firstError.code ?? null;
        }
        await db.collection('trips').doc(tripId).update(tripUpdate);
      }
    }

    res.status(200).json({ ok: true });
  }
);
