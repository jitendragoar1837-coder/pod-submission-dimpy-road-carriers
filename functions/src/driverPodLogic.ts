/**
 * Pure, zero-dependency business logic for Driver Link-Based POD Submission
 * and Meta WhatsApp Business Platform Cloud API (v27.0) delivery.
 *
 * Shared by Cloud Functions v2 (functions/src/driverPodFunctions.ts) and
 * directly executable unit tests (tests/driver-pod.test.ts).
 */

import * as crypto from 'crypto';

export const DRIVER_POD_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (Meta WhatsApp Cloud API image limit)
export const DRIVER_POD_DEFAULT_EXPIRY_DAYS = 7;
export const DRIVER_POD_MAX_EXPIRY_DAYS = 30;
/** Current latest supported Meta Graph API version (released November 4, 2026). */
export const DRIVER_POD_DEFAULT_WA_VERSION = 'v27.0';
export const SUPPORTED_WA_API_VERSIONS = ['v25.0', 'v26.0', 'v27.0'] as const;
export const DRIVER_POD_DEFAULT_TEMPLATE_LANG = 'en';
export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
export const DRIVER_POD_LOCK_TIMEOUT_MS = 2 * 60 * 1000; // 2 minutes stale-lock recovery
export const WA_ERROR_REENGAGEMENT_WINDOW_CLOSED = 131047;

export const ALLOWED_POD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedPodMimeType = (typeof ALLOWED_POD_MIME_TYPES)[number];

export type DriverLinkStatus = 'active' | 'processing' | 'submitted' | 'revoked';

export type WhatsAppDeliveryStatus =
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'retry_pending';

export type WhatsAppDeliveryMode = 'freeform_image' | 'template_image';

export interface DriverLinkRecord {
  tripId: string;
  lrNumber: string;
  tokenHash: string;
  tokenHint?: string;
  status: DriverLinkStatus;
  revoked: boolean;
  expiresAtMs: number;
  submittedAtMs?: number | null;
  processingStartedAtMs?: number | null;
}

export type DriverLinkCheckReason =
  | 'valid'
  | 'missing'
  | 'revoked'
  | 'expired'
  | 'already_submitted'
  | 'processing';

export interface DriverLinkCheckResult {
  usable: boolean;
  reason: DriverLinkCheckReason;
  message: string;
}

export interface DriverPodPublicTripView {
  companyName: string;
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  alreadySubmitted: boolean;
  hasDocketPhoto?: boolean;
  submittedBy?: 'Driver';
  submittedAtMs?: number | null;
  whatsappDeliveryStatus?: WhatsAppDeliveryStatus;
  expiresAtMs: number;
  whatsappConfigured: boolean;
  whatsappTemplateConfigured: boolean;
}

export interface RawPhotoInput {
  base64?: unknown;
  mimeType?: unknown;
  fileName?: unknown;
}

export interface ValidatedPhoto {
  buffer: Buffer;
  mimeType: AllowedPodMimeType;
  fileName: string;
  sizeBytes: number;
}

export interface PhotoValidationResult {
  ok: boolean;
  error?: string;
  front?: ValidatedPhoto;
  back?: ValidatedPhoto;
  docket?: ValidatedPhoto;
}

export interface WhatsAppCloudConfig {
  configured: boolean;
  missing: string[];
  accessToken: string;
  phoneNumberId: string;
  recipientNumber: string;
  apiVersion: string;
  apiVersionWarning?: string;
  webhookVerifyToken: string;
  appSecret: string;
  templateName: string;
  templateLanguage: string;
  templateConfigured: boolean;
}

export type WhatsAppDeliveryStrategy =
  | { mode: 'freeform_image'; reason: 'window_open' }
  | { mode: 'template_image'; reason: 'window_closed_template_ready' }
  | { mode: 'blocked'; reason: 'window_closed_no_template' };

/** Generates a 256-bit cryptographically secure URL-safe token. */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Returns the SHA-256 hex digest of a raw driver token. */
export function hashDriverToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/** Validates raw token syntax before hitting Firestore. */
export function isTokenFormatValid(rawToken: unknown): rawToken is string {
  return (
    typeof rawToken === 'string' &&
    rawToken.length >= 32 &&
    rawToken.length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(rawToken)
  );
}

/** Timing-safe equality check for digests/tokens/signatures. */
export function timingSafeStringEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Masks the token suffix for admin audit records without revealing the secret. */
export function getTokenHint(rawToken: string): string {
  return rawToken.slice(-6);
}

/** Normalizes WhatsApp recipient to digits-only E.164 format (e.g. 9198XXXXXXXX). */
export function formatWhatsAppRecipient(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Masks a WhatsApp number for safe audit logging (keeps last 4 digits). */
export function maskWhatsAppNumber(phone: string): string {
  const digits = formatWhatsAppRecipient(phone);
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

/** Checks whether the supplied Meta Graph API version is in the supported list. */
export function isSupportedWhatsAppApiVersion(version: string): boolean {
  return (SUPPORTED_WA_API_VERSIONS as readonly string[]).includes(version);
}

/** Reads Meta WhatsApp Cloud API configuration strictly from server-side env/secrets. */
export function extractWhatsAppConfig(
  env: Record<string, string | undefined>
): WhatsAppCloudConfig {
  const accessToken = (env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const recipientNumber = formatWhatsAppRecipient(env.WHATSAPP_RECIPIENT_NUMBER || '');
  const rawVersion = (env.WHATSAPP_API_VERSION || DRIVER_POD_DEFAULT_WA_VERSION).trim();
  const webhookVerifyToken = (env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  const appSecret = (env.WHATSAPP_APP_SECRET || '').trim();
  const templateName = (env.WHATSAPP_TEMPLATE_NAME || '').trim();
  const templateLanguage = (
    env.WHATSAPP_TEMPLATE_LANGUAGE || DRIVER_POD_DEFAULT_TEMPLATE_LANG
  ).trim();

  const missing: string[] = [];
  if (!accessToken) missing.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!recipientNumber || recipientNumber.length < 10) missing.push('WHATSAPP_RECIPIENT_NUMBER');

  let apiVersion = DRIVER_POD_DEFAULT_WA_VERSION;
  let apiVersionWarning: string | undefined;
  if (isSupportedWhatsAppApiVersion(rawVersion)) {
    apiVersion = rawVersion;
  } else if (rawVersion) {
    apiVersion = DRIVER_POD_DEFAULT_WA_VERSION;
    apiVersionWarning = `Configured WHATSAPP_API_VERSION "${rawVersion}" is deprecated or unsupported; using ${DRIVER_POD_DEFAULT_WA_VERSION}.`;
  }

  return {
    configured: missing.length === 0,
    missing,
    accessToken,
    phoneNumberId,
    recipientNumber,
    apiVersion,
    apiVersionWarning,
    webhookVerifyToken,
    appSecret,
    templateName,
    templateLanguage: /^[a-z]{2}(_[A-Z]{2})?$/.test(templateLanguage)
      ? templateLanguage
      : DRIVER_POD_DEFAULT_TEMPLATE_LANG,
    templateConfigured: Boolean(templateName),
  };
}

/**
 * Checks whether Meta's 24-hour customer service window is open based on the
 * most recent inbound WhatsApp message from the configured company number.
 */
export function isCustomerServiceWindowOpen(
  lastInboundAtMs: number | null | undefined,
  nowMs: number
): boolean {
  if (!lastInboundAtMs || !Number.isFinite(lastInboundAtMs) || lastInboundAtMs <= 0) {
    return false;
  }
  const elapsed = nowMs - lastInboundAtMs;
  return elapsed >= 0 && elapsed < CUSTOMER_SERVICE_WINDOW_MS;
}

/**
 * Selects the compliant Meta WhatsApp messaging path:
 * - Inside 24h customer service window -> free-form image message with media_id
 * - Outside 24h window + approved image-header template -> template message with media_id
 * - Outside 24h window + no approved template -> blocked (never falsifies delivery)
 */
export function determineWhatsAppDeliveryStrategy(
  windowOpen: boolean,
  templateConfigured: boolean
): WhatsAppDeliveryStrategy {
  if (windowOpen) {
    return { mode: 'freeform_image', reason: 'window_open' };
  }
  if (templateConfigured) {
    return { mode: 'template_image', reason: 'window_closed_template_ready' };
  }
  return { mode: 'blocked', reason: 'window_closed_no_template' };
}

/** Returns true if a Meta error code indicates a closed 24-hour customer service window. */
export function isWindowClosedErrorCode(errorCode: unknown): boolean {
  return Number(errorCode) === WA_ERROR_REENGAGEMENT_WINDOW_CLOSED;
}

/**
 * Builds Meta Graph API v27.0 payload for a free-form image message
 * (valid strictly inside an open 24-hour customer service window).
 */
export function buildWhatsAppFreeformImagePayload(
  recipientNumber: string,
  mediaId: string,
  caption: string
): Record<string, unknown> {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: formatWhatsAppRecipient(recipientNumber),
    type: 'image',
    image: {
      id: mediaId,
      caption,
    },
  };
}

/**
 * Builds Meta Graph API v27.0 payload for an approved UTILITY message template
 * with an IMAGE header (required when the 24-hour customer service window is closed).
 *
 * Expected approved template structure in Meta Business Manager:
 * - HEADER: format IMAGE
 * - BODY: "Dimpy Road Carrier Hyderabad | {{1}} submitted by Driver | Trip: {{2}} | Owner: {{3}} | Vehicle: {{4}} | Route: {{5}}"
 */
export function buildWhatsAppTemplateImagePayload(input: {
  recipientNumber: string;
  templateName: string;
  templateLanguage: string;
  mediaId: string;
  sideLabel: 'Front POD' | 'Back POD' | 'Docket Photo';
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
}): Record<string, unknown> {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: formatWhatsAppRecipient(input.recipientNumber),
    type: 'template',
    template: {
      name: input.templateName,
      language: {
        code: input.templateLanguage,
      },
      components: [
        {
          type: 'header',
          parameters: [
            {
              type: 'image',
              image: {
                id: input.mediaId,
              },
            },
          ],
        },
        {
          type: 'body',
          parameters: [
            { type: 'text', text: input.sideLabel },
            { type: 'text', text: input.tripNumber || '—' },
            { type: 'text', text: input.ownerName || 'Transport Owner' },
            { type: 'text', text: input.vehicleNumber || '—' },
            { type: 'text', text: `${input.routeFrom || '—'} → ${input.routeTo || '—'}` },
          ],
        },
      ],
    },
  };
}

/** Normalizes webhook status values into strict tracked states. */
export function normalizeWhatsAppWebhookStatus(
  rawStatus: unknown
): WhatsAppDeliveryStatus | null {
  if (
    rawStatus === 'sent' ||
    rawStatus === 'delivered' ||
    rawStatus === 'read' ||
    rawStatus === 'failed'
  ) {
    return rawStatus;
  }
  return null;
}

/** Checks link revocation, expiration, single-use submission lock, and processing state. */
export function isDriverLinkUsable(
  link: DriverLinkRecord | null | undefined,
  nowMs: number
): DriverLinkCheckResult {
  if (!link) {
    return {
      usable: false,
      reason: 'missing',
      message: 'This POD upload link is invalid or does not exist.',
    };
  }
  if (link.revoked || link.status === 'revoked') {
    return {
      usable: false,
      reason: 'revoked',
      message: 'This POD upload link has been revoked by Admin. Please request a new link.',
    };
  }
  if (link.status === 'submitted') {
    return {
      usable: false,
      reason: 'already_submitted',
      message: 'POD for this trip has already been submitted. Duplicate submissions are not allowed.',
    };
  }
  if (!Number.isFinite(link.expiresAtMs) || nowMs > link.expiresAtMs) {
    return {
      usable: false,
      reason: 'expired',
      message: 'This POD upload link has expired. Please ask Admin to share a fresh link.',
    };
  }
  if (
    link.status === 'processing' &&
    link.processingStartedAtMs &&
    nowMs - link.processingStartedAtMs < DRIVER_POD_LOCK_TIMEOUT_MS
  ) {
    return {
      usable: false,
      reason: 'processing',
      message: 'A submission for this trip is currently being processed. Please wait a moment.',
    };
  }
  return {
    usable: true,
    reason: 'valid',
    message: 'Link is active and ready for POD upload.',
  };
}

/**
 * Strictly projects a trip record into a non-financial driver-facing view.
 * NEVER exposes freight, commission, loading expenses, TDS, advance, balance, ownerUid, payments, or ledger.
 */
export function buildDriverPodPublicTripView(input: {
  lrNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  alreadySubmitted: boolean;
  hasDocketPhoto?: boolean;
  submittedAtMs?: number | null;
  whatsappDeliveryStatus?: WhatsAppDeliveryStatus;
  expiresAtMs: number;
  whatsappConfigured: boolean;
  whatsappTemplateConfigured: boolean;
}): DriverPodPublicTripView {
  return {
    companyName: 'Dimpy Road Carrier Hyderabad',
    tripNumber: input.lrNumber || '—',
    ownerName: input.ownerName || 'Transport Owner',
    vehicleNumber: input.vehicleNumber || '—',
    routeFrom: input.routeFrom || '—',
    routeTo: input.routeTo || '—',
    alreadySubmitted: Boolean(input.alreadySubmitted),
    hasDocketPhoto: Boolean(input.hasDocketPhoto),
    submittedBy: input.alreadySubmitted ? 'Driver' : undefined,
    submittedAtMs: input.alreadySubmitted ? (input.submittedAtMs ?? null) : null,
    whatsappDeliveryStatus: input.alreadySubmitted ? input.whatsappDeliveryStatus : undefined,
    expiresAtMs: input.expiresAtMs,
    whatsappConfigured: Boolean(input.whatsappConfigured),
    whatsappTemplateConfigured: Boolean(input.whatsappTemplateConfigured),
  };
}

/** Inspects file header magic bytes to confirm actual image type (prevents spoofed uploads). */
export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedPodMimeType | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function sanitizeFileName(raw: unknown, fallback: string, mimeType: AllowedPodMimeType): string {
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  if (typeof raw !== 'string' || !raw.trim()) {
    return `${fallback}.${ext}`;
  }
  const base = raw
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  if (!base) return `${fallback}.${ext}`;
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

function hasPhotoPayload(input: RawPhotoInput | undefined | null): boolean {
  return Boolean(input && typeof input === 'object' && typeof input.base64 === 'string' && input.base64.trim());
}

function decodeAndValidateSinglePhoto(
  input: RawPhotoInput | undefined | null,
  label: 'Front POD' | 'Back POD' | 'Docket Photo',
  fallbackBase: string,
  requireJpegOrPngForTemplate = false
): { ok: true; photo: ValidatedPhoto } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: `${label} photo is required.` };
  }
  if (typeof input.base64 !== 'string' || !input.base64.trim()) {
    return { ok: false, error: `${label} photo is required.` };
  }

  // Strip optional data URL prefix safely
  const rawBase64 = input.base64.trim().replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

  // Quick pre-decode guard to reject oversized payloads early
  const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
  if (estimatedBytes <= 0 || estimatedBytes > DRIVER_POD_MAX_FILE_BYTES + 1024) {
    return {
      ok: false,
      error: `${label} exceeds the 5 MB limit required for WhatsApp delivery.`,
    };
  }

  if (!/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
    return { ok: false, error: `${label} encoding is invalid.` };
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: `${label} is empty.` };
  }
  if (buffer.length > DRIVER_POD_MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `${label} must be 5 MB or smaller for WhatsApp delivery.`,
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      error: `${label} must be a valid JPEG, PNG, or WebP image file.`,
    };
  }
  if (requireJpegOrPngForTemplate && detectedMime === 'image/webp') {
    return {
      ok: false,
      error: `${label} must be JPEG or PNG for WhatsApp template header delivery.`,
    };
  }

  return {
    ok: true,
    photo: {
      buffer,
      mimeType: detectedMime,
      fileName: sanitizeFileName(input.fileName, fallbackBase, detectedMime),
      sizeBytes: buffer.length,
    },
  };
}

/**
 * Validates that Front POD and Back POD are BOTH present and valid images (<= 5 MB).
 * Docket Photo is strictly OPTIONAL — skipped when omitted, validated strictly when provided.
 */
export function validateDriverPodPhotos(
  front: RawPhotoInput | undefined | null,
  back: RawPhotoInput | undefined | null,
  docket?: RawPhotoInput | undefined | null,
  options?: { requireJpegOrPngForTemplate?: boolean }
): PhotoValidationResult {
  const strictTemplate = Boolean(options?.requireJpegOrPngForTemplate);

  const frontResult = decodeAndValidateSinglePhoto(
    front,
    'Front POD',
    'pod-front',
    strictTemplate
  );
  if (!frontResult.ok) {
    return { ok: false, error: frontResult.error };
  }

  const backResult = decodeAndValidateSinglePhoto(
    back,
    'Back POD',
    'pod-back',
    strictTemplate
  );
  if (!backResult.ok) {
    return { ok: false, error: backResult.error };
  }

  let validatedDocket: ValidatedPhoto | undefined;
  if (hasPhotoPayload(docket)) {
    const docketResult = decodeAndValidateSinglePhoto(
      docket,
      'Docket Photo',
      'pod-docket',
      strictTemplate
    );
    if (!docketResult.ok) {
      return { ok: false, error: docketResult.error };
    }
    validatedDocket = docketResult.photo;
  }

  return {
    ok: true,
    front: frontResult.photo,
    back: backResult.photo,
    docket: validatedDocket,
  };
}

/** Builds the WhatsApp media caption for Front POD, Back POD, or optional Docket Photo delivery. */
export function buildWhatsAppPodCaption(input: {
  side: 'Front POD' | 'Back POD' | 'Docket Photo';
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
}): string {
  return [
    `Dimpy Road Carrier Hyderabad`,
    `${input.side} — Submitted by Driver`,
    `Trip No.: ${input.tripNumber}`,
    `Owner: ${input.ownerName}`,
    `Vehicle: ${input.vehicleNumber}`,
    `Route: ${input.routeFrom} → ${input.routeTo}`,
  ].join('\n');
}

/** Validates Meta WhatsApp Webhook X-Hub-Signature-256 HMAC signature. */
export function verifyWhatsAppWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected =
    'sha256=' +
    crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex');
  return timingSafeStringEqual(signatureHeader.trim().toLowerCase(), expected.toLowerCase());
}

/**
 * Validates and normalizes the origin base URL used when building shareable driver links.
 * Accepts HTTPS origins (and localhost HTTP for local emulator testing only).
 */
export function normalizeDriverAppBaseUrl(
  candidate: unknown,
  fallbackBaseUrl: string
): string {
  const raw = typeof candidate === 'string' && candidate.trim() ? candidate.trim() : fallbackBaseUrl;
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      throw new Error('Invalid scheme');
    }
    return parsed.origin;
  } catch {
    return new URL(fallbackBaseUrl).origin;
  }
}

/** Builds a clean driver share URL supporting SPA hosting without requiring server rewrite rules. */
export function buildDriverShareUrl(baseUrl: string, rawToken: string): string {
  const origin = new URL(baseUrl).origin;
  return `${origin}/?driverPod=${encodeURIComponent(rawToken)}`;
}
