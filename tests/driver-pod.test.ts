import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import {
  buildDriverPodPublicTripView,
  buildDriverShareUrl,
  buildWhatsAppFreeformImagePayload,
  buildWhatsAppPodCaption,
  buildWhatsAppTemplateImagePayload,
  CUSTOMER_SERVICE_WINDOW_MS,
  determineWhatsAppDeliveryStrategy,
  detectImageMimeFromMagicBytes,
  DRIVER_POD_DEFAULT_WA_VERSION,
  DRIVER_POD_MAX_FILE_BYTES,
  extractWhatsAppConfig,
  generateSecureToken,
  hashDriverToken,
  isCustomerServiceWindowOpen,
  isDriverLinkUsable,
  isSupportedWhatsAppApiVersion,
  isTokenFormatValid,
  isWindowClosedErrorCode,
  maskWhatsAppNumber,
  normalizeDriverAppBaseUrl,
  normalizeWhatsAppWebhookStatus,
  timingSafeStringEqual,
  validateDriverPodPhotos,
  verifyWhatsAppWebhookSignature,
  WA_ERROR_REENGAGEMENT_WINDOW_CLOSED,
  type DriverLinkRecord,
} from '../functions/src/driverPodLogic';

// Minimal valid 12+ byte magic-byte stubs for unit tests
const VALID_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.from('fake-jpeg-data-bytes'),
]);
const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
  Buffer.from('fake-png-data-bytes'),
]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const now = Date.now();
const baseLink: DriverLinkRecord = {
  tripId: 'trip_abc123',
  lrNumber: 'TRP-261230-1001',
  tokenHash: hashDriverToken(generateSecureToken()),
  status: 'active',
  revoked: false,
  expiresAtMs: now + 3600_000,
};

test('defaults to Meta Graph API v27.0 and flags outdated v21.0', () => {
  assert.equal(DRIVER_POD_DEFAULT_WA_VERSION, 'v27.0');
  assert.equal(isSupportedWhatsAppApiVersion('v27.0'), true);
  assert.equal(isSupportedWhatsAppApiVersion('v26.0'), true);
  assert.equal(isSupportedWhatsAppApiVersion('v25.0'), true);
  assert.equal(isSupportedWhatsAppApiVersion('v21.0'), false);

  const outdated = extractWhatsAppConfig({
    WHATSAPP_ACCESS_TOKEN: 'meta-token',
    WHATSAPP_PHONE_NUMBER_ID: '1234567890',
    WHATSAPP_RECIPIENT_NUMBER: '+91 98765 43210',
    WHATSAPP_API_VERSION: 'v21.0',
  });
  assert.equal(outdated.apiVersion, 'v27.0');
  assert.equal(Boolean(outdated.apiVersionWarning?.includes('v21.0')), true);
});

test('generates unique 256-bit URL-safe tokens with valid format', () => {
  const t1 = generateSecureToken();
  const t2 = generateSecureToken();
  assert.notEqual(t1, t2);
  assert.equal(isTokenFormatValid(t1), true);
  assert.equal(isTokenFormatValid('short'), false);
  assert.equal(isTokenFormatValid('../evil/path'), false);
  assert.equal(isTokenFormatValid(null), false);
});

test('hashes tokens deterministically with SHA-256 and supports timing-safe comparison', () => {
  const raw = generateSecureToken();
  const h1 = hashDriverToken(raw);
  const h2 = hashDriverToken(raw);
  assert.equal(h1.length, 64);
  assert.equal(timingSafeStringEqual(h1, h2), true);
  assert.equal(timingSafeStringEqual(h1, hashDriverToken(generateSecureToken())), false);
});

test('validates link states: active, missing, revoked, expired, submitted, processing lock', () => {
  assert.equal(isDriverLinkUsable(baseLink, now).usable, true);
  assert.equal(isDriverLinkUsable(null, now).reason, 'missing');
  assert.equal(isDriverLinkUsable({ ...baseLink, revoked: true, status: 'revoked' }, now).reason, 'revoked');
  assert.equal(isDriverLinkUsable({ ...baseLink, expiresAtMs: now - 1000 }, now).reason, 'expired');
  assert.equal(isDriverLinkUsable({ ...baseLink, status: 'submitted', submittedAtMs: now - 5000 }, now).reason, 'already_submitted');
  assert.equal(isDriverLinkUsable({ ...baseLink, status: 'processing', processingStartedAtMs: now - 10_000 }, now).reason, 'processing');
  assert.equal(isDriverLinkUsable({ ...baseLink, status: 'processing', processingStartedAtMs: now - 5 * 60_000 }, now).usable, true);
});

test('evaluates 24-hour customer service window and delivery strategy accurately', () => {
  assert.equal(isCustomerServiceWindowOpen(null, now), false);
  assert.equal(isCustomerServiceWindowOpen(now - CUSTOMER_SERVICE_WINDOW_MS - 1000, now), false);
  assert.equal(isCustomerServiceWindowOpen(now - 2 * 3600_000, now), true);

  assert.deepEqual(determineWhatsAppDeliveryStrategy(true, false), {
    mode: 'freeform_image',
    reason: 'window_open',
  });
  assert.deepEqual(determineWhatsAppDeliveryStrategy(false, true), {
    mode: 'template_image',
    reason: 'window_closed_template_ready',
  });
  assert.deepEqual(determineWhatsAppDeliveryStrategy(false, false), {
    mode: 'blocked',
    reason: 'window_closed_no_template',
  });

  assert.equal(isWindowClosedErrorCode(WA_ERROR_REENGAGEMENT_WINDOW_CLOSED), true);
  assert.equal(isWindowClosedErrorCode(131047), true);
  assert.equal(isWindowClosedErrorCode(190), false);
});

test('builds compatible v27.0 freeform image and approved template image-header payloads', () => {
  const freeform = buildWhatsAppFreeformImagePayload('91 98765-43210', 'media_123', 'Front POD');
  assert.equal(freeform.type, 'image');
  assert.equal(freeform.to, '919876543210');

  const tpl = buildWhatsAppTemplateImagePayload({
    recipientNumber: '+91 98765 43210',
    templateName: 'drc_pod_submission_utility',
    templateLanguage: 'en',
    mediaId: 'media_456',
    sideLabel: 'Docket Photo',
    tripNumber: 'TRP-261230-1001',
    ownerName: 'Balaji Goods Carrier',
    vehicleNumber: 'MH40DC1412',
    routeFrom: 'Hyderabad',
    routeTo: 'Nagpur',
  });
  assert.equal(tpl.type, 'template');
  assert.equal(tpl.to, '919876543210');
  const templateObj = tpl.template as {
    name: string;
    components: Array<{ type: string; parameters: Array<Record<string, unknown>> }>;
  };
  assert.equal(templateObj.name, 'drc_pod_submission_utility');
  assert.equal(templateObj.components[0].type, 'header');
  assert.equal((templateObj.components[0].parameters[0].image as { id: string }).id, 'media_456');
  assert.equal(templateObj.components[1].type, 'body');
  assert.equal(templateObj.components[1].parameters.length, 5);
});

test('normalizes webhook delivery statuses honestly', () => {
  assert.equal(normalizeWhatsAppWebhookStatus('sent'), 'sent');
  assert.equal(normalizeWhatsAppWebhookStatus('delivered'), 'delivered');
  assert.equal(normalizeWhatsAppWebhookStatus('read'), 'read');
  assert.equal(normalizeWhatsAppWebhookStatus('failed'), 'failed');
  assert.equal(normalizeWhatsAppWebhookStatus('unknown'), null);
});

test('projects strictly non-financial trip fields for driver view including optional docket & WA status', () => {
  const view = buildDriverPodPublicTripView({
    lrNumber: 'TRP-261230-1001',
    ownerName: 'Balaji Goods Carrier',
    vehicleNumber: 'MH40DC1412',
    routeFrom: 'Hyderabad',
    routeTo: 'Nagpur',
    alreadySubmitted: true,
    hasDocketPhoto: true,
    submittedAtMs: now - 1000,
    whatsappDeliveryStatus: 'delivered',
    expiresAtMs: now + 3600_000,
    whatsappConfigured: true,
    whatsappTemplateConfigured: true,
  });
  assert.equal(view.companyName, 'Dimpy Road Carrier Hyderabad');
  assert.equal(view.hasDocketPhoto, true);
  assert.equal(view.whatsappDeliveryStatus, 'delivered');
  const keys = Object.keys(view);
  for (const forbidden of [
    'freightAmount',
    'commissionAmount',
    'loadingExpenses',
    'tdsAmount',
    'advancePaid',
    'balanceAmount',
    'ownerUid',
  ]) {
    assert.equal(keys.includes(forbidden), false);
  }
});

test('detects image magic bytes and rejects spoofed HTML/text', () => {
  assert.equal(detectImageMimeFromMagicBytes(VALID_JPEG), 'image/jpeg');
  assert.equal(detectImageMimeFromMagicBytes(VALID_PNG), 'image/png');
  assert.equal(detectImageMimeFromMagicBytes(VALID_WEBP), 'image/webp');
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from('<script>alert(1)</script>')), null);
});

test('requires Front & Back POD, keeps Docket strictly optional, validates Docket when provided', () => {
  // Missing mandatory Front/Back rejected
  assert.equal(
    validateDriverPodPhotos(undefined, { base64: VALID_PNG.toString('base64') }).ok,
    false
  );
  assert.equal(
    validateDriverPodPhotos({ base64: VALID_JPEG.toString('base64') }, undefined).ok,
    false
  );

  // Without optional Docket -> passes
  const noDocket = validateDriverPodPhotos(
    { base64: VALID_JPEG.toString('base64'), fileName: 'front.jpg' },
    { base64: VALID_PNG.toString('base64'), fileName: 'back.png' }
  );
  assert.equal(noDocket.ok, true);
  assert.equal(noDocket.docket, undefined);

  // With valid optional Docket -> passes and populates docket
  const withDocket = validateDriverPodPhotos(
    { base64: VALID_JPEG.toString('base64'), fileName: 'front.jpg' },
    { base64: VALID_PNG.toString('base64'), fileName: 'back.png' },
    { base64: VALID_JPEG.toString('base64'), fileName: 'docket.jpg' }
  );
  assert.equal(withDocket.ok, true);
  assert.equal(withDocket.docket?.mimeType, 'image/jpeg');

  // With invalid/spoofed optional Docket -> rejected
  const badDocket = validateDriverPodPhotos(
    { base64: VALID_JPEG.toString('base64'), fileName: 'front.jpg' },
    { base64: VALID_PNG.toString('base64'), fileName: 'back.png' },
    { base64: Buffer.from('not-an-image').toString('base64'), fileName: 'docket.jpg' }
  );
  assert.equal(badDocket.ok, false);

  // Template image header rejects WebP
  const webpInTemplate = validateDriverPodPhotos(
    { base64: VALID_WEBP.toString('base64'), fileName: 'front.webp' },
    { base64: VALID_PNG.toString('base64'), fileName: 'back.png' },
    undefined,
    { requireJpegOrPngForTemplate: true }
  );
  assert.equal(webpInTemplate.ok, false);
});

test('rejects oversized photo above 5 MB WhatsApp limit', () => {
  const big = Buffer.alloc(DRIVER_POD_MAX_FILE_BYTES + 100);
  VALID_JPEG.copy(big, 0);
  assert.equal(
    validateDriverPodPhotos(
      { base64: big.toString('base64'), fileName: 'huge.jpg' },
      { base64: VALID_PNG.toString('base64'), fileName: 'back.png' }
    ).ok,
    false
  );
});

test('flags missing WhatsApp Cloud API config honestly & masks recipient', () => {
  const empty = extractWhatsAppConfig({});
  assert.equal(empty.configured, false);
  assert.deepEqual(empty.missing, [
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_RECIPIENT_NUMBER',
  ]);
  assert.equal(empty.templateConfigured, false);

  const ready = extractWhatsAppConfig({
    WHATSAPP_ACCESS_TOKEN: 'meta-token',
    WHATSAPP_PHONE_NUMBER_ID: '1234567890',
    WHATSAPP_RECIPIENT_NUMBER: '+91 98765 43210',
    WHATSAPP_TEMPLATE_NAME: 'drc_pod_submission_utility',
    WHATSAPP_TEMPLATE_LANGUAGE: 'en',
  });
  assert.equal(ready.configured, true);
  assert.equal(ready.apiVersion, 'v27.0');
  assert.equal(ready.templateConfigured, true);
  assert.equal(ready.recipientNumber, '919876543210');
  assert.equal(maskWhatsAppNumber(ready.recipientNumber), '********3210');
});

test('verifies Meta WhatsApp HMAC-SHA256 webhook signature', () => {
  const secret = 'test-app-secret';
  const payload = JSON.stringify({ object: 'whatsapp_business_account' });
  const goodSig =
    'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(verifyWhatsAppWebhookSignature(payload, goodSig, secret), true);
  assert.equal(verifyWhatsAppWebhookSignature(payload, goodSig + '0', secret), false);
  assert.equal(verifyWhatsAppWebhookSignature(payload, undefined, secret), false);
  assert.equal(verifyWhatsAppWebhookSignature(payload, goodSig, ''), false);
});

test('normalizes share URLs safely and builds Docket caption', () => {
  const token = generateSecureToken();
  const base = normalizeDriverAppBaseUrl('javascript:alert(1)', 'https://dmp-pod---dimpy-road-carrier.web.app');
  assert.equal(base, 'https://dmp-pod---dimpy-road-carrier.web.app');
  assert.equal(buildDriverShareUrl(base, token).startsWith('https://dmp-pod---dimpy-road-carrier.web.app/?driverPod='), true);
  const caption = buildWhatsAppPodCaption({
    side: 'Docket Photo',
    tripNumber: 'TRP-261230-1001',
    ownerName: 'Balaji Goods Carrier',
    vehicleNumber: 'MH40DC1412',
    routeFrom: 'Hyderabad',
    routeTo: 'Nagpur',
  });
  assert.equal(caption.includes('Docket Photo — Submitted by Driver'), true);
});

console.log(`\nALL ${passed} DRIVER POD V27 TESTS PASSED`);
