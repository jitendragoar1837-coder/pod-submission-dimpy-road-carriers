import * as admin from 'firebase-admin';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import {
  buildAdminDailyDigestPayload,
  buildNewRegistrationNotification,
  buildNewTripNotification,
  buildPaymentRecordedNotification,
  buildPodReceivedNotification,
  buildPodReminderPayload,
  buildReminderDispatchId,
  buildTripUnloadedNotification,
  calculateIstPendingDays,
  DEFAULT_REMINDER_CRON,
  extractMillis,
  getIstDateKey,
  INITIAL_ADMIN_UID,
  isPodPhysicallyConfirmedServer,
  sanitizeDocIdSegment,
  shouldSendPodReminder,
  TIME_ZONE,
  URGENT_THRESHOLD_DAYS,
  type NotificationDocumentDraft,
  type PaymentRecord,
  type TripRecord,
  type UserRecord,
} from './reminderLogic';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

const REGION = 'asia-south1';
const REMINDER_SCHEDULE = process.env.POD_REMINDER_SCHEDULE || DEFAULT_REMINDER_CRON;
const REMINDER_TZ = process.env.POD_REMINDER_TZ || TIME_ZONE;

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

async function writeNotificationAndPush(draft: NotificationDocumentDraft): Promise<void> {
  const notifRef = db.collection('notifications').doc(draft.id);
  const existing = await notifRef.get();
  if (existing.exists) {
    logger.info('Notification already exists; skipping duplicate write.', {
      notificationId: draft.id,
    });
    return;
  }

  await notifRef.set({
    ...draft,
    read: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await sendPushToUserTokens(draft.recipientUid, draft);
}

/**
 * Sends FCM Web Push multicast to every registered device token for `targetUid`.
 * Automatically deletes expired, invalid, or unregistered tokens to keep the collection clean.
 */
async function sendPushToUserTokens(
  targetUid: string,
  draft: NotificationDocumentDraft
): Promise<{ sent: number; failed: number; pruned: number }> {
  const tokensRef = db.collection('users').doc(targetUid).collection('fcmTokens');
  const tokenSnap = await tokensRef.get();

  if (tokenSnap.empty) {
    return { sent: 0, failed: 0, pruned: 0 };
  }

  const entries: Array<{ docId: string; token: string }> = [];
  for (const docSnap of tokenSnap.docs) {
    const token = docSnap.get('token');
    if (typeof token === 'string' && token.length >= 20) {
      entries.push({ docId: docSnap.id, token });
    }
  }

  if (entries.length === 0) {
    return { sent: 0, failed: 0, pruned: 0 };
  }

  let sent = 0;
  let failed = 0;
  let pruned = 0;
  const CHUNK_SIZE = 500;

  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    const message: admin.messaging.MulticastMessage = {
      tokens: chunk.map((e) => e.token),
      notification: {
        title: draft.title,
        body: draft.body,
      },
      data: {
        title: draft.title,
        body: draft.body,
        url: draft.url,
        targetNav: draft.targetNav,
        tripId: draft.tripId || '',
        notificationId: draft.id,
        severity: draft.severity,
        tag: draft.tag,
      },
      webpush: {
        notification: {
          title: draft.title,
          body: draft.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: draft.tag,
          requireInteraction: draft.severity === 'alert',
        },
        fcmOptions: {
          link: draft.url,
        },
      },
    };

    const response = await messaging.sendEachForMulticast(message);
    sent += response.successCount;
    failed += response.failureCount;

    const deleteOps: Array<Promise<unknown>> = [];
    response.responses.forEach((resp, idx) => {
      if (!resp.success && resp.error?.code && INVALID_TOKEN_CODES.has(resp.error.code)) {
        const staleDocId = chunk[idx].docId;
        pruned += 1;
        deleteOps.push(tokensRef.doc(staleDocId).delete());
      }
    });

    if (deleteOps.length > 0) {
      await Promise.allSettled(deleteOps);
    }
  }

  return { sent, failed, pruned };
}

/**
 * Scheduled Daily POD Reminder Job (Default: 9:00 AM Asia/Kolkata).
 * - Processes ONLY trips with valid `unloadedAt` and NOT physically confirmed received.
 * - Digital POD uploads and courier dockets do NOT stop reminders.
 * - Uses Firestore Transaction locking on `/podReminderDispatches/{dispatchId}` for strict
 *   idempotency across retries or overlapping scheduler executions.
 */
export const dailyPodReminderScheduler = onSchedule(
  {
    region: REGION,
    schedule: REMINDER_SCHEDULE,
    timeZone: REMINDER_TZ,
    retryCount: 2,
    memory: '256MiB',
  },
  async () => {
    const nowMs = Date.now();
    const istDateKey = getIstDateKey(nowMs);

    // Query unconfirmed trips (double-checked server-side below)
    const tripsSnap = await db
      .collection('trips')
      .where('adminConfirmedPhysicalPod', '==', false)
      .get();

    let dispatchedOwners = 0;
    let skippedDuplicate = 0;
    let skippedNotEligible = 0;
    let totalPendingActive = 0;
    let urgentPendingActive = 0;
    let firstUrgentTripId: string | undefined;

    for (const tripDoc of tripsSnap.docs) {
      const tripData = tripDoc.data() as Omit<TripRecord, 'id'>;
      const trip: TripRecord = { id: tripDoc.id, ...tripData };

      if (!shouldSendPodReminder(trip)) {
        skippedNotEligible += 1;
        continue;
      }

      const unloadedMs = extractMillis(trip.unloadedAt);
      if (!unloadedMs) {
        skippedNotEligible += 1;
        continue;
      }

      const pendingDays = calculateIstPendingDays(unloadedMs, nowMs);
      totalPendingActive += 1;
      if (pendingDays >= URGENT_THRESHOLD_DAYS) {
        urgentPendingActive += 1;
        if (!firstUrgentTripId) firstUrgentTripId = trip.id;
      }

      const dispatchId = buildReminderDispatchId(trip.id, istDateKey);
      const dispatchRef = db.collection('podReminderDispatches').doc(dispatchId);

      // Atomic transaction lock guarantees exactly-once dispatch per trip per IST date
      const claimed = await db.runTransaction(async (tx) => {
        const freshTripSnap = await tx.get(tripDoc.ref);
        if (!freshTripSnap.exists) return false;
        const freshTrip: TripRecord = {
          id: freshTripSnap.id,
          ...(freshTripSnap.data() as Omit<TripRecord, 'id'>),
        };
        if (!shouldSendPodReminder(freshTrip)) return false;

        const existingDispatch = await tx.get(dispatchRef);
        if (existingDispatch.exists) return false;

        const draft = buildPodReminderPayload(freshTrip, pendingDays, istDateKey);
        const notifRef = db.collection('notifications').doc(draft.id);

        tx.set(dispatchRef, {
          tripId: freshTrip.id,
          ownerUid: freshTrip.ownerUid,
          istDateKey,
          pendingDays,
          isUrgent: pendingDays >= URGENT_THRESHOLD_DAYS,
          notificationId: draft.id,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        tx.set(notifRef, {
          ...draft,
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        return draft;
      });

      if (!claimed) {
        skippedDuplicate += 1;
        continue;
      }

      await sendPushToUserTokens(claimed.recipientUid, claimed);
      dispatchedOwners += 1;
    }

    // Send at most one Admin daily summary / 10+ day urgent alert per IST date
    if (totalPendingActive > 0) {
      const adminDispatchId = `admin-digest_${sanitizeDocIdSegment(istDateKey)}`;
      const adminDispatchRef = db.collection('podReminderDispatches').doc(adminDispatchId);

      const claimedDigest = await db.runTransaction(async (tx) => {
        const existing = await tx.get(adminDispatchRef);
        if (existing.exists) return false;

        const digest = buildAdminDailyDigestPayload({
          istDateKey,
          totalPending: totalPendingActive,
          urgentCount: urgentPendingActive,
          urgentTripId: firstUrgentTripId,
        });

        tx.set(adminDispatchRef, {
          recipientUid: INITIAL_ADMIN_UID,
          istDateKey,
          totalPending: totalPendingActive,
          urgentCount: urgentPendingActive,
          notificationId: digest.id,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        tx.set(db.collection('notifications').doc(digest.id), {
          ...digest,
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        return digest;
      });

      if (claimedDigest) {
        await sendPushToUserTokens(INITIAL_ADMIN_UID, claimedDigest);
      }
    }

    logger.info('Daily POD reminder scheduler finished.', {
      istDateKey,
      dispatchedOwners,
      skippedDuplicate,
      skippedNotEligible,
      totalPendingActive,
      urgentPendingActive,
    });
  }
);

/**
 * Trigger: New Transport Owner registration awaiting Admin approval.
 */
export const onUserPendingCreated = onDocumentCreated(
  { region: REGION, document: 'users/{userId}' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data() as Omit<UserRecord, 'uid'>;
    if (data.role !== 'owner' || data.status !== 'pending') return;

    const draft = buildNewRegistrationNotification({
      uid: snap.id,
      ...data,
    });
    await writeNotificationAndPush(draft);
  }
);

/**
 * Trigger: New Trip assigned by Admin → notify Transport Owner.
 */
export const onTripCreated = onDocumentCreated(
  { region: REGION, document: 'trips/{tripId}' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const trip: TripRecord = {
      id: snap.id,
      ...(snap.data() as Omit<TripRecord, 'id'>),
    };
    if (!trip.ownerUid) return;

    const draft = buildNewTripNotification(trip);
    await writeNotificationAndPush(draft);
  }
);

/**
 * Trigger: Trip lifecycle transitions:
 *   1. Owner marks Truck Unloaded (`unloadedAt` added) → notify Admin.
 *   2. Admin confirms physical original POD receipt → notify Owner & reminders stop.
 */
export const onTripUpdated = onDocumentUpdated(
  { region: REGION, document: 'trips/{tripId}' },
  async (event) => {
    const change = event.data;
    if (!change) return;

    const before: TripRecord = {
      id: change.before.id,
      ...(change.before.data() as Omit<TripRecord, 'id'>),
    };
    const after: TripRecord = {
      id: change.after.id,
      ...(change.after.data() as Omit<TripRecord, 'id'>),
    };

    const wasUnloaded = Boolean(extractMillis(before.unloadedAt));
    const nowUnloaded = Boolean(extractMillis(after.unloadedAt));
    if (!wasUnloaded && nowUnloaded && !isPodPhysicallyConfirmedServer(after)) {
      const draft = buildTripUnloadedNotification(after);
      await writeNotificationAndPush(draft);
    }

    const wasConfirmed = isPodPhysicallyConfirmedServer(before);
    const nowConfirmed = isPodPhysicallyConfirmedServer(after);
    if (!wasConfirmed && nowConfirmed && after.ownerUid) {
      const draft = buildPodReceivedNotification(after);
      await writeNotificationAndPush(draft);
    }
  }
);

/**
 * Trigger: Admin records Advance / Final Balance payment with UTR → notify Owner.
 */
export const onPaymentCreated = onDocumentCreated(
  { region: REGION, document: 'payments/{paymentId}' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const payment: PaymentRecord = {
      id: snap.id,
      ...(snap.data() as Omit<PaymentRecord, 'id'>),
    };
    if (!payment.ownerUid || !payment.utrNumber) return;

    const draft = buildPaymentRecordedNotification(payment);
    await writeNotificationAndPush(draft);
  }
);

// Driver Link-Based POD Submission & Meta WhatsApp Business Cloud API
export {
  createDriverPodLink,
  revokeDriverPodLink,
  getDriverPodTrip,
  submitDriverPod,
  driverPodWhatsAppWebhook,
} from './driverPodFunctions';

