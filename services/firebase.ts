import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup, signOut, onAuthStateChanged, User, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Phase 1 Firebase App Check Readiness (reCAPTCHA Enterprise, Monitor Mode)
// Strictly guarded against SSR, Vitest offline harness, and missing site key.
let appCheck: AppCheck | null = null;
const isVitestEnv =
  import.meta.env.MODE === 'test' ||
  Boolean((import.meta.env as Record<string, unknown>).VITEST);
const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined;

if (typeof window !== 'undefined' && !isVitestEnv && recaptchaSiteKey) {
  try {
    if (import.meta.env.DEV) {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
    }
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('[AppCheck] Non-fatal initialization warning:', err);
  }
}

export { appCheck };
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const functions = getFunctions(app);
export const storage: FirebaseStorage | null = (() => {
  try {
    return getStorage(app);
  } catch {
    return null;
  }
})();

// Emulator bindings have been explicitly removed to ensure localhost strictly connects to the live production database.

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters?.({ prompt: 'select_account' });

let isSigningIn = false;

export const signInWithGoogle = async () => {
  if (isSigningIn) {
    console.warn('Sign-in already in progress');
    return null;
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: any) {
    console.error('Error signing in with Google:', error);
    // Ignore cases where popup is closed or blocked to avoid assertion errors later
    if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-blocked' || error.code === 'auth/popup-closed-by-user') {
      return null;
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const reauthenticateWithGoogle = async () => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No authenticated user session found.');
  }
  const result = await reauthenticateWithPopup(currentUser, googleProvider);
  // Force-refresh ID token so the new auth_time claim is embedded immediately for Cloud Functions
  await result.user.getIdToken(true);
  return result.user;
};

export const logout = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Error signing out:', error);
    throw error;
  }
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

import { doc, getDocFromServer } from 'firebase/firestore';

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Firestore connection verified.");
  } catch (error) {
    if (error instanceof Error && error.message.includes('permission')) {
        // This is fine, it means we connected but were rejected, which is expected for some rules
        console.log("Firestore connection verified (Permission check).");
    } else if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    } else {
        console.warn("Firestore connection check produced an unexpected message:", error);
    }
  }
}
testConnection();

export { onAuthStateChanged };
export type { User };
