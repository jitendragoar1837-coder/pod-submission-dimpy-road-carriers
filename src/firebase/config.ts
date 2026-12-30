import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

/**
 * Exact Firebase Web SDK configuration for the existing
 * "DRC POD - Dimpy Road Carrier Hyderabad" project.
 * Default Cloud Firestore database location: asia-south1 (Mumbai).
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyBVlRBeQtKBr9G5FMbfYNDWYZIQduadJiY',
  authDomain: 'dmp-pod---dimpy-road-carrier.firebaseapp.com',
  projectId: 'dmp-pod---dimpy-road-carrier',
  storageBucket: 'dmp-pod---dimpy-road-carrier.firebasestorage.app',
  messagingSenderId: '44777396610',
  appId: '1:44777396610:web:b1c4cf2adc3c538f26179b',
  measurementId: 'G-C1YRG15MYZ',
};

/**
 * Initial Admin account identifiers.
 * Admin authorization is strictly keyed on this exact Firebase Auth UID.
 */
export const INITIAL_ADMIN_UID = 'sSNbLwhXqNfFF9Gcqhx1RG9CLlE2';
export const INITIAL_ADMIN_NAME = 'Jitendra';
export const INITIAL_ADMIN_EMAIL = 'dimpyroadcarriers@gmail.com';

// Initialize Firebase App exactly once and reuse across the application.
export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Firebase Authentication with browser-local persistence.
export const auth: Auth = getAuth(firebaseApp);

export const authPersistenceReady: Promise<void> = setPersistence(
  auth,
  browserLocalPersistence
).catch((error) => {
  console.warn('Could not enable browserLocalPersistence for Firebase Auth:', error);
});

// Existing default Cloud Firestore database (asia-south1 / Mumbai).
export const db: Firestore = getFirestore(firebaseApp);

// Optional Analytics — initialized safely without interfering with core Firebase setup.
let analyticsInstance: Analytics | null = null;
export async function initOptionalAnalytics(): Promise<Analytics | null> {
  if (analyticsInstance) return analyticsInstance;
  try {
    const supported = await isSupported();
    if (supported) {
      analyticsInstance = getAnalytics(firebaseApp);
    }
  } catch {
    // Analytics is optional; ignore unsupported environments (e.g., restricted iframes).
  }
  return analyticsInstance;
}

/**
 * Lightweight startup connectivity check against the default Firestore database.
 * Permission denials prove the server is reachable; only offline errors warn on config.
 */
export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}

export function isInitialAdminUid(uid: string | null | undefined): boolean {
  return Boolean(uid && uid === INITIAL_ADMIN_UID);
}
