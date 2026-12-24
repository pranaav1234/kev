import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { STATIC_SITE_CONTENT } from '../data/staticCatalog';
import { auth, googleProvider } from '../services/firebase';
import { checkIsFirestoreAdmin, fetchPublicSiteContent } from '../services/firestoreData';
import { SiteContent, SystemStatus, User } from '../types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  loading: boolean;
  siteContent: SiteContent | null;
  systemStatus: SystemStatus | null;
  apiError: string | null;
  statusLoaded: boolean;
  refreshSession: () => Promise<void>;
  refreshContent: () => Promise<void>;
  applyAuthResponse: (user: User, token: string) => void;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signInWithGoogle: () => Promise<User>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function mapFirebaseUser(fbUser: FirebaseUser): Promise<User> {
  const isAdmin = await checkIsFirestoreAdmin(fbUser.uid, fbUser.email, fbUser.emailVerified);
  return {
    id: fbUser.uid,
    name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Administrator',
    email: fbUser.email || '',
    phone: fbUser.phoneNumber || '',
    role: isAdmin ? 'admin' : 'customer',
    emailVerified: fbUser.emailVerified,
    phoneVerified: Boolean(fbUser.phoneNumber),
    addresses: [],
    createdAt: fbUser.metadata.creationTime || new Date().toISOString(),
  };
}

const FIREBASE_SYSTEM_STATUS: SystemStatus = {
  adminConfigured: true,
  adminOtpConfigured: false,
  setupTokenRequired: false,
  envAdminOverride: false,
  smsConfigured: false,
  razorpayConfigured: false,
  smtpConfigured: true,
  databaseMode: 'firebase_firestore',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [siteContent, setSiteContent] = useState<SiteContent | null>(STATIC_SITE_CONTENT);

  const refreshContent = useCallback(async () => {
    const content = await fetchPublicSiteContent();
    setSiteContent(content);
  }, []);

  const refreshSession = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      setUser(null);
      return;
    }
    await current.reload();
    await current.getIdToken(true);
    setUser(await mapFirebaseUser(current));
  }, []);

  useEffect(() => {
    let active = true;
    void refreshContent();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      try {
        if (fbUser) {
          const mapped = await mapFirebaseUser(fbUser);
          if (active) setUser(mapped);
        } else if (active) {
          setUser(null);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) {
          setAuthReady(true);
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshContent]);

  const applyAuthResponse = useCallback((nextUser: User) => {
    setUser(nextUser);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<User> => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const mapped = await mapFirebaseUser(cred.user);
    setUser(mapped);
    return mapped;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User> => {
    const cred = await signInWithPopup(auth, googleProvider);
    const mapped = await mapFirebaseUser(cred.user);
    setUser(mapped);
    return mapped;
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        loading,
        siteContent,
        systemStatus: FIREBASE_SYSTEM_STATUS,
        apiError: null,
        statusLoaded: true,
        refreshSession,
        refreshContent,
        applyAuthResponse,
        signInWithEmail,
        signInWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
