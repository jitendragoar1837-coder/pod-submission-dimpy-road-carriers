import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type User,
  type Unsubscribe,
} from 'firebase/auth';
import { auth, authPersistenceReady, isInitialAdminUid } from './config';
import {
  createPendingOwnerProfile,
  resolveUserProfileAfterAuth,
  type PendingOwnerInput,
  type UserProfile,
} from './firestore';

export interface AuthSessionResult {
  user: User;
  profile: UserProfile | null;
}

/**
 * Signs in an existing Admin or Transport Owner with Firebase Email/Password Auth.
 * Initializes the Admin Firestore profile only if UID exactly matches INITIAL_ADMIN_UID.
 */
export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthSessionResult> {
  await authPersistenceReady;
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await resolveUserProfileAfterAuth(credential.user);
  return { user: credential.user, profile };
}

/**
 * Registers a new Transport Owner account using Firebase Email/Password Auth.
 * Always writes role = 'owner' and status = 'pending'. Never creates an Admin account.
 */
export async function registerPendingOwner(
  input: PendingOwnerInput & { password: string }
): Promise<AuthSessionResult> {
  await authPersistenceReady;
  const credential = await createUserWithEmailAndPassword(
    auth,
    input.email.trim(),
    input.password
  );

  // Defensive safeguard: ensure registration can never overwrite the initial Admin UID.
  if (isInitialAdminUid(credential.user.uid)) {
    const profile = await resolveUserProfileAfterAuth(credential.user);
    return { user: credential.user, profile };
  }

  const profile = await createPendingOwnerProfile(credential.user.uid, {
    name: input.name,
    email: credential.user.email ?? input.email,
    companyName: input.companyName,
    phone: input.phone,
  });

  return { user: credential.user, profile };
}

/**
 * Sends a Firebase password recovery email to the specified account.
 */
export async function resetPasswordByEmail(email: string): Promise<void> {
  await authPersistenceReady;
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuthChanges(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}
