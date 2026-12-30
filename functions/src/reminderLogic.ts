/**
 * Pure, zero-dependency POD Reminder & Notification business logic.
 * Shared by Cloud Functions v2 (functions/src/index.ts) and directly
 * executable unit tests (tests/reminder-automation.test.ts).
 */

export const INITIAL_ADMIN_UID = 'sSNbLwhXqNfFF9Gcqhx1RG9CLlE2';
export const TIME_ZONE = 'Asia/Kolkata';
export const DEFAULT_REMINDER_CRON = '0 9 * * *';
export const URGENT_THRESHOLD_DAYS = 10;

export type TimestampLike =
  | { toMillis: () => number }
  | { seconds: number; nanoseconds?: number }
  | Date
  | number
  | string
  | null
  | undefined;

export interface TripRecord {
  id: string;
  ownerUid: string;
  lrNumber?: string;
  vehicleNumber?: string;
  routeFrom?: string;
  routeTo?: string;
  freightAmount?: number;
  advancePaid?: number;
  balanceAmount?: number;
  status?: string;
  podStatus?: string;
  adminConfirmedPhysicalPod?: boolean;
  unloadedAt?: TimestampLike;
  adminConfirmedAt?: TimestampLike;
  createdAt?: TimestampLike;
  // Digital POD upload & courier metadata (never stop reminders)
  digitalPodSubmitted?: boolean;
  courierDocketNumber?: string;
}

export interface PaymentRecord {
  id: string;
  ownerUid: string;
  tripId: string;
  lrNumber?: string;
  amount: number;
  utrNumber: string;
  type: string;
  mode?: string;
  status?: string;
}

export interface UserRecord {
  uid: string;
  name?: string;
  companyName?: string;
  email?: string;
  role?: string;
  status?: string;
}

export type NotificationSeverity = 'alert' | 'warning' | 'info' | 'success';
export type NotificationCategory =
  | 'registration'
  | 'trip_assigned'
  | 'trip_unloaded'
  | 'pod_daily'
  | 'pod_urgent'
  | 'pod_received'
  | 'payment';

export interface NotificationDocumentDraft {
  id: string;
  recipientRole: 'admin' | 'owner';
  recipientUid: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  category: NotificationCategory;
  targetNav: string;
  tripId?: string;
  ownerUid?: string;
  url: string;
  tag: string;
  pendingDays?: number;
  istDateKey?: string;
  read: false;
}

/**
 * Safely convert Firestore Timestamp, Date, number, or ISO string to epoch milliseconds.
 * Returns null when missing or invalid.
 */
export function extractMillis(value: TimestampLike): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof value === 'object') {
    if ('toMillis' in value && typeof value.toMillis === 'function') {
      try {
        const ms = value.toMillis();
        return Number.isFinite(ms) && ms > 0 ? ms : null;
      } catch {
        return null;
      }
    }
    if ('seconds' in value && typeof value.seconds === 'number') {
      const nanos = typeof value.nanoseconds === 'number' ? value.nanoseconds : 0;
      const ms = value.seconds * 1000 + Math.floor(nanos / 1_000_000);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
  }
  return null;
}

export function hasValidTimestamp(value: TimestampLike): boolean {
  return extractMillis(value) !== null;
}

/**
 * Formats an epoch timestamp into a YYYY-MM-DD calendar key in Asia/Kolkata (IST).
 */
export function getIstDateKey(dateMs: number): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(dateMs));
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function istKeyToDayIndex(istKey: string): number {
  const [y, m, d] = istKey.split('-').map((n) => Number(n));
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Computes whole calendar days elapsed in IST since the truck was unloaded.
 * Never returns negative values.
 */
export function calculateIstPendingDays(unloadedAtMs: number, nowMs: number): number {
  if (!Number.isFinite(unloadedAtMs) || !Number.isFinite(nowMs)) return 0;
  const startKey = getIstDateKey(unloadedAtMs);
  const nowKey = getIstDateKey(nowMs);
  const diff = istKeyToDayIndex(nowKey) - istKeyToDayIndex(startKey);
  return diff > 0 ? diff : 0;
}

/**
 * Strict server-side confirmation check.
 * Reminders stop ONLY when ALL three physical receipt conditions hold simultaneously:
 *   1. podStatus === 'Received'
 *   2. adminConfirmedPhysicalPod === true
 *   3. adminConfirmedAt is a valid server timestamp
 */
export function isPodPhysicallyConfirmedServer(trip: TripRecord): boolean {
  return (
    trip.podStatus === 'Received' &&
    trip.adminConfirmedPhysicalPod === true &&
    hasValidTimestamp(trip.adminConfirmedAt)
  );
}

/**
 * Determines whether daily POD reminders must run for a trip.
 * - Starts ONLY after Owner marks Truck Unloaded (`unloadedAt` valid timestamp).
 * - Digital POD upload does NOT stop reminders.
 * - Courier / docket entry (`podStatus === 'In Courier'`) does NOT stop reminders.
 * - Stops ONLY after Admin confirms physical receipt of original POD.
 */
export function shouldSendPodReminder(trip: TripRecord): boolean {
  if (isPodPhysicallyConfirmedServer(trip)) return false;
  if (!trip.ownerUid || !trip.id) return false;
  return hasValidTimestamp(trip.unloadedAt);
}

export function formatInrServer(amount?: number): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export function sanitizeDocIdSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

/**
 * Deterministic idempotency key ensuring at most ONE reminder dispatch per trip per IST date.
 */
export function buildReminderDispatchId(tripId: string, istDateKey: string): string {
  return `pod-rem_${sanitizeDocIdSegment(tripId)}_${sanitizeDocIdSegment(istDateKey)}`;
}

export function buildDeepLink(params: {
  targetNav: string;
  tripId?: string;
  notificationId?: string;
}): string {
  const sp = new URLSearchParams();
  if (params.targetNav) sp.set('nav', params.targetNav);
  if (params.tripId) sp.set('tripId', params.tripId);
  if (params.notificationId) sp.set('nid', params.notificationId);
  const qs = sp.toString();
  return qs ? `/?${qs}` : '/';
}

/**
 * Builds the Owner daily or 10+ day urgent POD reminder notification draft.
 */
export function buildPodReminderPayload(
  trip: TripRecord,
  pendingDays: number,
  istDateKey: string
): NotificationDocumentDraft {
  const safeDays = Math.max(0, Math.floor(pendingDays));
  const isUrgent = safeDays >= URGENT_THRESHOLD_DAYS;
  const vehicle = (trip.vehicleNumber || trip.lrNumber || 'Truck').trim();
  const route =
    trip.routeFrom && trip.routeTo ? `${trip.routeFrom} → ${trip.routeTo}` : trip.lrNumber || '';
  const notifId = `notif_${buildReminderDispatchId(trip.id, istDateKey)}`;
  const targetNav = 'upload_pod';

  return {
    id: notifId,
    recipientRole: 'owner',
    recipientUid: trip.ownerUid,
    title: isUrgent
      ? `POD PENDING – URGENT (${safeDays} Days) — ${vehicle}`
      : `POD Pending Reminder (Day ${safeDays}) — ${vehicle}`,
    body: isUrgent
      ? `URGENT: Original physical POD for ${vehicle}${route ? ` (${route})` : ''} has been pending for ${safeDays} days since unloading. Upload front & back POD and courier the original immediately to Dimpy Road Carrier.`
      : `Original physical POD for ${vehicle}${route ? ` (${route})` : ''} is pending (${safeDays} day${safeDays === 1 ? '' : 's'} since unloading). Reminders stop only when Admin confirms physical receipt.`,
    severity: isUrgent ? 'alert' : 'warning',
    category: isUrgent ? 'pod_urgent' : 'pod_daily',
    targetNav,
    tripId: trip.id,
    ownerUid: trip.ownerUid,
    url: buildDeepLink({ targetNav, tripId: trip.id, notificationId: notifId }),
    tag: isUrgent ? `pod-urgent-${trip.id}` : `pod-daily-${trip.id}`,
    pendingDays: safeDays,
    istDateKey,
    read: false,
  };
}

/**
 * Builds the daily Admin digest notification draft summarizing pending / 10+ day urgent PODs.
 */
export function buildAdminDailyDigestPayload(params: {
  istDateKey: string;
  totalPending: number;
  urgentCount: number;
  urgentTripId?: string;
}): NotificationDocumentDraft {
  const { istDateKey, totalPending, urgentCount, urgentTripId } = params;
  const notifId = `notif_admin-digest_${sanitizeDocIdSegment(istDateKey)}`;
  const hasUrgent = urgentCount > 0;
  const targetNav = 'pod_pending_report';
  return {
    id: notifId,
    recipientRole: 'admin',
    recipientUid: INITIAL_ADMIN_UID,
    title: hasUrgent
      ? `POD PENDING – URGENT: ${urgentCount} Trip${urgentCount === 1 ? '' : 's'} Over 10 Days`
      : `Daily POD Summary: ${totalPending} Pending POD${totalPending === 1 ? '' : 's'}`,
    body: hasUrgent
      ? `${urgentCount} unloaded trip${urgentCount === 1 ? ' is' : 's are'} overdue by 10+ days (${totalPending} total pending original POD receipt). Open POD Pending Report to follow up.`
      : `${totalPending} unloaded trip${totalPending === 1 ? ' is' : 's are'} awaiting physical original POD confirmation.`,
    severity: hasUrgent ? 'alert' : 'warning',
    category: hasUrgent ? 'pod_urgent' : 'pod_daily',
    targetNav,
    tripId: urgentTripId,
    url: buildDeepLink({ targetNav, notificationId: notifId }),
    tag: `admin-pod-digest-${istDateKey}`,
    pendingDays: hasUrgent ? URGENT_THRESHOLD_DAYS : 1,
    istDateKey,
    read: false,
  };
}

export function buildNewTripNotification(trip: TripRecord): NotificationDocumentDraft {
  const vehicle = (trip.vehicleNumber || trip.lrNumber || 'Truck').trim();
  const route =
    trip.routeFrom && trip.routeTo ? `${trip.routeFrom} → ${trip.routeTo}` : 'Assigned Route';
  const notifId = `notif_trip-new_${sanitizeDocIdSegment(trip.id)}`;
  const targetNav = 'trips';
  return {
    id: notifId,
    recipientRole: 'owner',
    recipientUid: trip.ownerUid,
    title: `New Trip Assigned — ${vehicle}`,
    body: `${route} · Freight ${formatInrServer(trip.freightAmount)}. Mark Truck Unloaded only after actual unloading.`,
    severity: 'info',
    category: 'trip_assigned',
    targetNav,
    tripId: trip.id,
    ownerUid: trip.ownerUid,
    url: buildDeepLink({ targetNav, tripId: trip.id, notificationId: notifId }),
    tag: `trip-new-${trip.id}`,
    read: false,
  };
}

export function buildTripUnloadedNotification(trip: TripRecord): NotificationDocumentDraft {
  const vehicle = (trip.vehicleNumber || trip.lrNumber || 'Truck').trim();
  const route =
    trip.routeFrom && trip.routeTo ? `${trip.routeFrom} → ${trip.routeTo}` : 'Route';
  const notifId = `notif_trip-unload_${sanitizeDocIdSegment(trip.id)}`;
  const targetNav = 'trip_details';
  return {
    id: notifId,
    recipientRole: 'admin',
    recipientUid: INITIAL_ADMIN_UID,
    title: `Truck Unloaded — ${vehicle}`,
    body: `${route}. Daily POD reminders have now started and will continue until original physical POD is confirmed received.`,
    severity: 'warning',
    category: 'trip_unloaded',
    targetNav,
    tripId: trip.id,
    ownerUid: trip.ownerUid,
    url: buildDeepLink({ targetNav, tripId: trip.id, notificationId: notifId }),
    tag: `trip-unload-${trip.id}`,
    read: false,
  };
}

export function buildPodReceivedNotification(trip: TripRecord): NotificationDocumentDraft {
  const vehicle = (trip.vehicleNumber || trip.lrNumber || 'Truck').trim();
  const route =
    trip.routeFrom && trip.routeTo ? `${trip.routeFrom} → ${trip.routeTo}` : trip.lrNumber || '';
  const notifId = `notif_pod-recv_${sanitizeDocIdSegment(trip.id)}`;
  const targetNav = 'payments';
  return {
    id: notifId,
    recipientRole: 'owner',
    recipientUid: trip.ownerUid,
    title: `Original POD Received — ${vehicle}`,
    body: `Dimpy Road Carrier confirmed physical receipt of the original POD${route ? ` (${route})` : ''}. Daily reminders have stopped and Final Balance payment is now unlocked.`,
    severity: 'success',
    category: 'pod_received',
    targetNav,
    tripId: trip.id,
    ownerUid: trip.ownerUid,
    url: buildDeepLink({ targetNav, tripId: trip.id, notificationId: notifId }),
    tag: `pod-recv-${trip.id}`,
    read: false,
  };
}

export function buildPaymentRecordedNotification(
  payment: PaymentRecord
): NotificationDocumentDraft {
  const notifId = `notif_pay_${sanitizeDocIdSegment(payment.id)}`;
  const targetNav = 'payments';
  return {
    id: notifId,
    recipientRole: 'owner',
    recipientUid: payment.ownerUid,
    title: `${payment.type} Transferred — ${formatInrServer(payment.amount)}`,
    body: `UTR: ${payment.utrNumber} (${payment.mode || 'NEFT'}) · Status: ${payment.status || 'Processing'}. Your ledger statement has been updated.`,
    severity: 'success',
    category: 'payment',
    targetNav,
    tripId: payment.tripId,
    ownerUid: payment.ownerUid,
    url: buildDeepLink({ targetNav, tripId: payment.tripId, notificationId: notifId }),
    tag: `pay-${payment.id}`,
    read: false,
  };
}

export function buildNewRegistrationNotification(user: UserRecord): NotificationDocumentDraft {
  const label = (user.companyName || user.name || user.email || 'New Owner').trim();
  const notifId = `notif_reg_${sanitizeDocIdSegment(user.uid)}`;
  const targetNav = 'owners';
  return {
    id: notifId,
    recipientRole: 'admin',
    recipientUid: INITIAL_ADMIN_UID,
    title: `New Registration Request — ${label}`,
    body: `${user.email || 'New transport owner'} registered and is awaiting Admin approval before accessing DRC POD.`,
    severity: 'warning',
    category: 'registration',
    targetNav,
    ownerUid: user.uid,
    url: buildDeepLink({ targetNav, notificationId: notifId }),
    tag: `reg-${user.uid}`,
    read: false,
  };
}

/**
 * Pure batch evaluator used by the scheduled job & Phase 5 tests.
 * Given trips, current time, and already-dispatched IDs, returns exact new dispatches
 * and owner/admin notification drafts without ever duplicating on retry.
 */
export function evaluateDailyReminderRun(params: {
  trips: TripRecord[];
  nowMs: number;
  existingDispatchIds: Set<string>;
}): {
  istDateKey: string;
  newDispatches: Array<{
    dispatchId: string;
    tripId: string;
    ownerUid: string;
    pendingDays: number;
    isUrgent: boolean;
    notification: NotificationDocumentDraft;
  }>;
  skippedConfirmedCount: number;
  skippedNotUnloadedCount: number;
  skippedAlreadyDispatchedCount: number;
  adminDigest: NotificationDocumentDraft | null;
} {
  const { trips, nowMs, existingDispatchIds } = params;
  const istDateKey = getIstDateKey(nowMs);

  const newDispatches: Array<{
    dispatchId: string;
    tripId: string;
    ownerUid: string;
    pendingDays: number;
    isUrgent: boolean;
    notification: NotificationDocumentDraft;
  }> = [];

  let skippedConfirmedCount = 0;
  let skippedNotUnloadedCount = 0;
  let skippedAlreadyDispatchedCount = 0;
  let totalPendingActive = 0;
  let urgentPendingActive = 0;
  let firstUrgentTripId: string | undefined;

  for (const trip of trips) {
    if (isPodPhysicallyConfirmedServer(trip)) {
      skippedConfirmedCount += 1;
      continue;
    }
    const unloadedMs = extractMillis(trip.unloadedAt);
    if (!unloadedMs || !shouldSendPodReminder(trip)) {
      skippedNotUnloadedCount += 1;
      continue;
    }

    const pendingDays = calculateIstPendingDays(unloadedMs, nowMs);
    const isUrgent = pendingDays >= URGENT_THRESHOLD_DAYS;
    totalPendingActive += 1;
    if (isUrgent) {
      urgentPendingActive += 1;
      if (!firstUrgentTripId) firstUrgentTripId = trip.id;
    }

    const dispatchId = buildReminderDispatchId(trip.id, istDateKey);
    if (existingDispatchIds.has(dispatchId)) {
      skippedAlreadyDispatchedCount += 1;
      continue;
    }

    newDispatches.push({
      dispatchId,
      tripId: trip.id,
      ownerUid: trip.ownerUid,
      pendingDays,
      isUrgent,
      notification: buildPodReminderPayload(trip, pendingDays, istDateKey),
    });
  }

  const adminDigest =
    totalPendingActive > 0
      ? buildAdminDailyDigestPayload({
          istDateKey,
          totalPending: totalPendingActive,
          urgentCount: urgentPendingActive,
          urgentTripId: firstUrgentTripId,
        })
      : null;

  return {
    istDateKey,
    newDispatches,
    skippedConfirmedCount,
    skippedNotUnloadedCount,
    skippedAlreadyDispatchedCount,
    adminDigest,
  };
}
