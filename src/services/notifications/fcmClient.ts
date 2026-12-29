import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import { db, firebaseApp } from '../../firebase/config';

const DEVICE_TOKEN_KEY_PREFIX = 'dmp_pod_fcm_token_id_';

export type PushPlatform = 'android-web' | 'ios-pwa' | 'desktop-web' | 'web';

export type FcmStatusCode =
  | 'enabled'
  | 'permission_default'
  | 'permission_denied'
  | 'ios_install_required'
  | 'unsupported'
  | 'vapid_missing'
  | 'rules_pending'
  | 'sw_unavailable'
  | 'error';

export interface FcmEnableResult {
  ok: boolean;
  code: FcmStatusCode;
  message: string;
  tokenDocId?: string;
  platform?: PushPlatform;
}

export interface FcmEnvironmentState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  isIOS: boolean;
  isStandalone: boolean;
  vapidConfigured: boolean;
  registeredTokenDocId: string | null;
}

let messagingInstance: Messaging | null = null;

function getVapidKey(): string {
  const raw = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectPlatform(): PushPlatform {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (detectIOS()) return 'ios-pwa';
  if (/Android/i.test(ua)) return 'android-web';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop-web';
  return 'web';
}

/**
 * Generates a deterministic Firestore-safe document ID (matching `^[a-zA-Z0-9_-]+$`)
 * from an FCM registration token so re-registering the same device updates in place.
 */
async function hashTokenToDocId(token: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(token);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `dev_${hex.slice(0, 40)}`;
  }
  // Fallback deterministic alphanumeric ID for constrained environments
  let h = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `dev_${Math.abs(h >>> 0).toString(16)}_${token.length}`;
}

function getStoredTokenDocId(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${DEVICE_TOKEN_KEY_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

function setStoredTokenDocId(uid: string, docId: string | null): void {
  try {
    const key = `${DEVICE_TOKEN_KEY_PREFIX}${uid}`;
    if (docId) window.localStorage.setItem(key, docId);
    else window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

async function getMessagingSafe(): Promise<Messaging | null> {
  if (messagingInstance) return messagingInstance;
  try {
    const supported = await isSupported();
    if (!supported) return null;
    messagingInstance = getMessaging(firebaseApp);
    return messagingInstance;
  } catch {
    return null;
  }
}

export async function inspectFcmEnvironment(uid?: string): Promise<FcmEnvironmentState> {
  const isIOS = detectIOS();
  const isStandalone = detectStandalone();
  const vapidConfigured = getVapidKey().length > 0;
  const permission: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';

  let supported = false;
  try {
    supported = await isSupported();
  } catch {
    supported = false;
  }

  return {
    supported,
    permission,
    isIOS,
    isStandalone,
    vapidConfigured,
    registeredTokenDocId: uid ? getStoredTokenDocId(uid) : null,
  };
}

/**
 * Registers this device for Firebase Cloud Messaging Web Push using the
 * SINGLE unified Service Worker (src/sw.ts via vite-plugin-pwa injectManifest).
 * Never prompts automatically — call ONLY from an explicit user click.
 */
export async function enableFcmForUser(uid: string): Promise<FcmEnableResult> {
  if (!uid) {
    return {
      ok: false,
      code: 'error',
      message: 'Please sign in before enabling push notifications.',
    };
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      code: 'unsupported',
      message: 'This browser does not support Web Push notifications.',
    };
  }

  // iOS Safari strictly requires Home Screen PWA installation (iOS 16.4+) for Web Push.
  if (detectIOS() && !detectStandalone()) {
    return {
      ok: false,
      code: 'ios_install_required',
      message:
        'On iPhone/iPad (iOS 16.4+), tap Share → Add to Home Screen, then open DMP POD from the Home Screen icon to enable push notifications.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission === 'denied') {
    return {
      ok: false,
      code: 'permission_denied',
      message:
        'Notifications are blocked in your browser/device settings. Allow notifications for DMP POD in site settings and try again.',
    };
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      code: 'permission_default',
      message: 'Notification permission prompt was dismissed.',
    };
  }

  const vapidKey = getVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      code: 'vapid_missing',
      message:
        'Browser alerts are allowed while the app is open. Full background push awaits VITE_FIREBASE_VAPID_KEY from Firebase Console → Cloud Messaging → Web Push certificates.',
    };
  }

  const messaging = await getMessagingSafe();
  if (!messaging) {
    return {
      ok: false,
      code: 'unsupported',
      message:
        'Firebase Cloud Messaging is not supported in this browser environment (in-app browser alerts remain active).',
    };
  }

  if (!('serviceWorker' in navigator)) {
    return {
      ok: false,
      code: 'sw_unavailable',
      message: 'Service Worker is not available in this browser.',
    };
  }

  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.ready;
  } catch {
    return {
      ok: false,
      code: 'sw_unavailable',
      message: 'Unified DMP POD Service Worker is not ready yet. Reload the app and try again.',
    };
  }

  let token = '';
  try {
    token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
  } catch (err) {
    return {
      ok: false,
      code: 'error',
      message:
        err instanceof Error
          ? `Could not obtain push token: ${err.message}`
          : 'Could not obtain push token from Firebase Cloud Messaging.',
    };
  }

  if (!token || token.length < 20) {
    return {
      ok: false,
      code: 'error',
      message: 'Firebase Cloud Messaging returned an empty registration token.',
    };
  }

  const tokenDocId = await hashTokenToDocId(token);
  const platform = detectPlatform();
  const userAgent = (navigator.userAgent || '').slice(0, 240);
  const tokenRef = doc(db, 'users', uid, 'fcmTokens', tokenDocId);

  try {
    const existing = await getDoc(tokenRef);
    if (existing.exists()) {
      await updateDoc(tokenRef, {
        token,
        ownerUid: uid,
        platform,
        userAgent,
        standalone: detectStandalone(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(tokenRef, {
        token,
        ownerUid: uid,
        platform,
        userAgent,
        standalone: detectStandalone(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    setStoredTokenDocId(uid, tokenDocId);
    return {
      ok: true,
      code: 'enabled',
      message: `Background push notifications enabled on this ${platform === 'ios-pwa' ? 'iPhone/iPad PWA' : platform === 'android-web' ? 'Android device' : 'browser'}.`,
      tokenDocId,
      platform,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      return {
        ok: false,
        code: 'rules_pending',
        message:
          'Push token generated, but Firestore blocked saving under users/{uid}/fcmTokens until firestore.rules.proposed is reviewed and published.',
      };
    }
    return {
      ok: false,
      code: 'error',
      message: `Could not store push token: ${msg}`,
    };
  }
}

/**
 * Removes this device's FCM registration token from Firestore and invalidates it locally.
 * Safe no-op if no token was registered or rules are not yet published.
 */
export async function disableFcmForUser(uid: string): Promise<void> {
  if (!uid) return;
  const tokenDocId = getStoredTokenDocId(uid);

  if (tokenDocId) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'fcmTokens', tokenDocId));
    } catch {
      // Safe best-effort cleanup (e.g., offline or baseline rules still active)
    }
  }

  try {
    const messaging = await getMessagingSafe();
    if (messaging) {
      await deleteToken(messaging);
    }
  } catch {
    // Ignore unsupported / already invalidated token errors
  }

  setStoredTokenDocId(uid, null);
}

/**
 * Subscribes to foreground FCM messages while the app tab/window is open.
 * Returns an unsubscribe function. Safe no-op when unsupported or unconfigured.
 */
export function subscribeForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): () => void {
  let active = true;
  let unsub: (() => void) | null = null;

  if (!getVapidKey()) {
    return () => {};
  }

  void getMessagingSafe().then((messaging) => {
    if (!active || !messaging) return;
    try {
      unsub = onMessage(messaging, (payload) => {
        if (active) onPayload(payload);
      });
    } catch {
      // Ignore environments without push support
    }
  });

  return () => {
    active = false;
    if (unsub) unsub();
  };
}
