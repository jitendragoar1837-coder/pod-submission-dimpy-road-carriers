import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  authPersistenceReady,
  initOptionalAnalytics,
  isInitialAdminUid,
  testFirestoreConnection,
} from '../firebase/config';
import {
  subscribeToAuthChanges,
  signOutUser,
} from '../firebase/auth';
import {
  resolveUserProfileAfterAuth,
  type UserProfile,
} from '../firebase/firestore';
import { getFriendlyAuthError } from '../firebase/firestoreErrors';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileError: string | null;
  isInitialAdmin: boolean;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  setSessionProfile: (user: User, profile: UserProfile | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfileForUser = useCallback(async (firebaseUser: User) => {
    setProfileError(null);
    try {
      const resolved = await resolveUserProfileAfterAuth(firebaseUser);
      setProfile(resolved);
    } catch (error) {
      setProfile(null);
      setProfileError(getFriendlyAuthError(error));
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    // Non-blocking startup checks for Firestore reachability & optional Analytics.
    void testFirestoreConnection();
    void initOptionalAnalytics();

    authPersistenceReady.finally(() => {
      if (!active) return;
      unsubscribe = subscribeToAuthChanges(async (firebaseUser) => {
        if (!active) return;
        setUser(firebaseUser);

        if (!firebaseUser) {
          setProfile(null);
          setProfileError(null);
          setAuthReady(true);
          return;
        }

        await loadProfileForUser(firebaseUser);
        if (active) {
          setAuthReady(true);
        }
      });
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadProfileForUser]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfileForUser(user);
  }, [user, loadProfileForUser]);

  const logout = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setProfile(null);
    setProfileError(null);
  }, []);

  const setSessionProfile = useCallback((nextUser: User, nextProfile: UserProfile | null) => {
    setUser(nextUser);
    setProfile(nextProfile);
    setProfileError(null);
  }, []);

  const isInitialAdmin = isInitialAdminUid(user?.uid);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        profileError,
        isInitialAdmin,
        refreshProfile,
        logout,
        setSessionProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
