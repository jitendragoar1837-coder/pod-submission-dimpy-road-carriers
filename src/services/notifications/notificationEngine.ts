import type {
  ComputedNotification,
  FirestoreCourier,
  FirestorePayment,
  FirestorePod,
  FirestoreTrip,
  NotificationPreferences,
} from '../../types';
import {
  formatDateShort,
  formatINR,
  getTripPendingDays,
  isTripReminderActive,
  timestampToMillis,
  type UserProfile,
} from '../../firebase/firestore';

const READ_KEY_PREFIX = 'dmp_pod_notif_read_';
const PREF_KEY_PREFIX = 'dmp_pod_notif_prefs_';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  browserAlertsEnabled: false,
  dailyPodReminderEnabled: true,
  urgent10DayAlertEnabled: true,
  paymentAlertEnabled: true,
};

export function loadReadNotificationIds(uid: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`${READ_KEY_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(uid: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(`${READ_KEY_PREFIX}${uid}`, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNotificationPreferences(uid: string): NotificationPreferences {
  try {
    const raw = window.localStorage.getItem(`${PREF_KEY_PREFIX}${uid}`);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      browserAlertsEnabled: Boolean(parsed.browserAlertsEnabled),
      dailyPodReminderEnabled:
        typeof parsed.dailyPodReminderEnabled === 'boolean'
          ? parsed.dailyPodReminderEnabled
          : true,
      urgent10DayAlertEnabled:
        typeof parsed.urgent10DayAlertEnabled === 'boolean'
          ? parsed.urgent10DayAlertEnabled
          : true,
      paymentAlertEnabled:
        typeof parsed.paymentAlertEnabled === 'boolean' ? parsed.paymentAlertEnabled : true,
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPreferences(
  uid: string,
  prefs: NotificationPreferences
): void {
  try {
    window.localStorage.setItem(`${PREF_KEY_PREFIX}${uid}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export type BrowserPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getBrowserNotificationPermission(): BrowserPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    return res;
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: title.slice(0, 40),
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
          })
        )
        .catch(() => {});
    }
  }
}

function ownerLabel(ownerMap: Map<string, UserProfile>, ownerUid: string): string {
  const o = ownerMap.get(ownerUid);
  return o?.companyName?.trim() || o?.name?.trim() || 'Transport Owner';
}

export function computeAdminNotifications(params: {
  users: UserProfile[];
  trips: FirestoreTrip[];
  pods: FirestorePod[];
  couriers: FirestoreCourier[];
  readIds: Set<string>;
}): ComputedNotification[] {
  const { users, trips, pods, couriers, readIds } = params;
  const ownerMap = new Map(users.map((u) => [u.uid, u]));
  const items: ComputedNotification[] = [];

  // 1. Pending owner registration requests
  for (const u of users) {
    if (u.role === 'owner' && u.status === 'pending') {
      const id = `reg-${u.uid}`;
      const ts = timestampToMillis(u.createdAt);
      items.push({
        id,
        title: `New Registration: ${u.companyName || u.name}`,
        description: `${u.email} is awaiting Admin approval before accessing DMP POD.`,
        timeLabel: ts ? formatDateShort(u.createdAt) : 'Pending approval',
        sortTime: ts || Date.now(),
        severity: 'warning',
        category: 'registration',
        read: readIds.has(id),
        targetAdminNav: 'owners',
        ownerUid: u.uid,
      });
    }
  }

  // 2. Active POD reminders (ONLY after Truck Unloaded & until Admin confirms original POD)
  for (const trip of trips) {
    if (!isTripReminderActive(trip)) continue;
    const days = getTripPendingDays(trip);
    const owner = ownerLabel(ownerMap, trip.ownerUid);
    const isUrgent = days >= 10;
    const id = `${isUrgent ? 'urgent' : 'daily'}-${trip.id}-${Math.floor(days)}`;
    items.push({
      id,
      title: isUrgent
        ? `Urgent ${days}d POD Overdue — ${trip.vehicleNumber}`
        : `POD Pending (${days}d) — ${trip.vehicleNumber}`,
      description: `${owner} · ${trip.routeFrom} → ${trip.routeTo}. Reminders continue until original POD is confirmed received.`,
      timeLabel: `Unloaded ${formatDateShort(trip.unloadedAt)}`,
      sortTime: timestampToMillis(trip.unloadedAt) + (isUrgent ? 86400000 * 30 : 0),
      severity: isUrgent ? 'alert' : 'warning',
      category: isUrgent ? 'pod_urgent' : 'pod_daily',
      read: readIds.has(id),
      targetAdminNav: 'pod_pending_report',
      tripId: trip.id,
      ownerUid: trip.ownerUid,
    });
  }

  // 3. Digital PODs submitted awaiting physical original confirmation
  for (const pod of pods) {
    if (pod.status === 'Submitted') {
      const trip = trips.find((t) => t.id === pod.tripId);
      if (trip?.adminConfirmedPhysicalPod) continue;
      const id = `pod-sub-${pod.id}`;
      const ts = timestampToMillis(pod.submittedAt || pod.updatedAt || pod.createdAt);
      items.push({
        id,
        title: `Digital POD Uploaded — ${trip?.vehicleNumber ?? 'Trip'}`,
        description: `${ownerLabel(ownerMap, pod.ownerUid)} uploaded front & back POD copies. Confirm original receipt to stop reminders.`,
        timeLabel: ts ? formatDateShort(pod.submittedAt || pod.createdAt) : 'Recent',
        sortTime: ts,
        severity: 'info',
        category: 'pod_submitted',
        read: readIds.has(id),
        targetAdminNav: 'pod',
        tripId: pod.tripId,
        ownerUid: pod.ownerUid,
      });
    }
  }

  // 4. Courier dispatches
  for (const c of couriers) {
    const id = `cur-${c.id}`;
    const ts = timestampToMillis(c.createdAt);
    items.push({
      id,
      title: `Courier Dispatched — ${c.docketNumber}`,
      description: `${ownerLabel(ownerMap, c.ownerUid)} sent ${c.lrNumbers.length} trip(s) via ${c.courierName}. Reminders remain active until physical receipt.`,
      timeLabel: ts ? formatDateShort(c.createdAt) : 'Recent',
      sortTime: ts,
      severity: 'info',
      category: 'courier',
      read: readIds.has(id),
      targetAdminNav: 'courier',
      ownerUid: c.ownerUid,
    });
  }

  return items.sort((a, b) => b.sortTime - a.sortTime).slice(0, 60);
}

export function computeOwnerNotifications(params: {
  ownerUid: string;
  trips: FirestoreTrip[];
  payments: FirestorePayment[];
  readIds: Set<string>;
}): ComputedNotification[] {
  const { ownerUid, trips, payments, readIds } = params;
  const items: ComputedNotification[] = [];

  for (const trip of trips) {
    if (trip.ownerUid !== ownerUid) continue;

    // 1. New Trip Assigned
    const assignedId = `trip-new-${trip.id}`;
    const createdMs = timestampToMillis(trip.createdAt);
    items.push({
      id: assignedId,
      title: `New Trip Assigned — ${trip.vehicleNumber}`,
      description: `${trip.routeFrom} → ${trip.routeTo} · Freight ${formatINR(trip.freightAmount)}. Mark Truck Unloaded after actual unloading.`,
      timeLabel: createdMs ? formatDateShort(trip.createdAt) : 'Assigned',
      sortTime: createdMs,
      severity: 'info',
      category: 'trip_assigned',
      read: readIds.has(assignedId),
      targetOwnerNav: 'trips',
      tripId: trip.id,
      ownerUid,
    });

    // 2. Daily / Urgent POD Pending (ONLY after Truck Unloaded & before Admin confirmation)
    if (isTripReminderActive(trip)) {
      const days = getTripPendingDays(trip);
      const isUrgent = days >= 10;
      const remId = `own-${isUrgent ? 'urgent' : 'daily'}-${trip.id}-${Math.floor(days)}`;
      items.push({
        id: remId,
        title: isUrgent
          ? `Urgent POD Pending (${days} Days) — ${trip.vehicleNumber}`
          : `Daily POD Reminder (${days}d) — ${trip.vehicleNumber}`,
        description: `POD is submitted via the trip-specific Driver Link shared by Admin on WhatsApp. Courier the original POD to Dimpy Road Carrier. Reminders stop only after Admin confirms physical receipt.`,
        timeLabel: `Unloaded ${formatDateShort(trip.unloadedAt)}`,
        sortTime: timestampToMillis(trip.unloadedAt) + (isUrgent ? 86400000 * 60 : 86400000),
        severity: isUrgent ? 'alert' : 'warning',
        category: isUrgent ? 'pod_urgent' : 'pod_daily',
        read: readIds.has(remId),
        targetOwnerNav: 'trips',
        tripId: trip.id,
        ownerUid,
      });
    }

    // 3. POD Received Confirmation
    if (trip.adminConfirmedPhysicalPod) {
      const recvId = `pod-recv-${trip.id}`;
      const confMs = timestampToMillis(trip.adminConfirmedAt || trip.updatedAt);
      items.push({
        id: recvId,
        title: `Original POD Received — ${trip.vehicleNumber}`,
        description: `Dimpy Road Carrier confirmed physical receipt for ${trip.routeFrom} → ${trip.routeTo}. Final Balance payment is now eligible.`,
        timeLabel: confMs ? formatDateShort(trip.adminConfirmedAt) : 'Confirmed',
        sortTime: confMs,
        severity: 'success',
        category: 'pod_received',
        read: readIds.has(recvId),
        targetOwnerNav: 'payments',
        tripId: trip.id,
        ownerUid,
      });
    }
  }

  // 4. Payment Successfully Transferred
  for (const pay of payments) {
    if (pay.ownerUid !== ownerUid) continue;
    const payId = `pay-${pay.id}`;
    const payMs = timestampToMillis(pay.createdAt);
    items.push({
      id: payId,
      title: `${pay.type} Transferred — ${formatINR(pay.amount)}`,
      description: `UTR: ${pay.utrNumber} (${pay.mode || 'NEFT'}) · Status: ${pay.status}. Your ledger statement has been updated.`,
      timeLabel: payMs ? formatDateShort(pay.createdAt) : 'Recorded',
      sortTime: payMs,
      severity: 'success',
      category: 'payment',
      read: readIds.has(payId),
      targetOwnerNav: 'payments',
      tripId: pay.tripId,
      ownerUid,
    });
  }

  return items.sort((a, b) => b.sortTime - a.sortTime).slice(0, 60);
}
