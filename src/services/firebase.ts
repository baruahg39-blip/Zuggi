import { initializeApp, getApps } from 'firebase/app';
import { 
  getAuth, 
  signOut as fbSignOut,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  getDoc, 
  setDoc as rawSetDoc, 
  updateDoc as rawUpdateDoc, 
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc as rawAddDoc, 
  onSnapshot, 
  orderBy,
  serverTimestamp,
  getDocFromServer,
  deleteDoc,
  runTransaction,
  writeBatch,
  type DocumentReference,
  type CollectionReference,
  type SetOptions,
  type UpdateData,
  type WithFieldValue,
  type PartialWithFieldValue,
  type DocumentData
} from 'firebase/firestore';
import firebaseConfigJson from '../../firebase-applet-config.json';

// Authorized Platform Owner / Super Admin
export const SUPER_ADMIN_EMAIL = 'baruahg39@gmail.com';
export const SUPER_ADMIN_NAME = 'Gunjan Pandit';
export const SUPER_ADMIN_PHONE = '+91 9678944132';
export const SUPER_ADMIN_PHONE_10 = '9678944132';

const firebaseConfig = {
  apiKey: firebaseConfigJson.apiKey,
  authDomain: firebaseConfigJson.authDomain,
  projectId: firebaseConfigJson.projectId,
  storageBucket: firebaseConfigJson.storageBucket,
  messagingSenderId: firebaseConfigJson.messagingSenderId,
  appId: firebaseConfigJson.appId
};

// Initialize default Firebase App singleton (coexists safely with named FCM app)
export const app = getApps().find((existing) => existing.name === '[DEFAULT]') || initializeApp(firebaseConfig);

// Initialize Authentication
export const auth = getAuth(app);

// Initialize Firestore (using specific provisioned databaseId if provided)
export const db = firebaseConfigJson.firestoreDatabaseId && firebaseConfigJson.firestoreDatabaseId !== '(default)'
  ? getFirestore(app, firebaseConfigJson.firestoreDatabaseId)
  : getFirestore(app);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips any plain-object keys whose value is `undefined`
 * (and converts `undefined` array entries to `null`) while preserving
 * Firestore sentinels (serverTimestamp, Timestamp, GeoPoint, DocumentReference, Date).
 */
export function sanitizeFirestoreData<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : sanitizeFirestoreData(item))) as unknown as T;
  }
  if (isPlainObject(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val === undefined) continue;
      cleaned[key] = sanitizeFirestoreData(val);
    }
    return cleaned as T;
  }
  return value;
}

export function setDoc<AppModelType, DbModelType extends DocumentData>(
  reference: DocumentReference<AppModelType, DbModelType>,
  data: WithFieldValue<AppModelType>
): Promise<void>;
export function setDoc<AppModelType, DbModelType extends DocumentData>(
  reference: DocumentReference<AppModelType, DbModelType>,
  data: PartialWithFieldValue<AppModelType>,
  options: SetOptions
): Promise<void>;
export function setDoc<AppModelType, DbModelType extends DocumentData>(
  reference: DocumentReference<AppModelType, DbModelType>,
  data: WithFieldValue<AppModelType> | PartialWithFieldValue<AppModelType>,
  options?: SetOptions
): Promise<void> {
  const sanitized = sanitizeFirestoreData(data);
  if (options !== undefined) {
    return rawSetDoc(reference, sanitized as PartialWithFieldValue<AppModelType>, options);
  }
  return rawSetDoc(reference, sanitized as WithFieldValue<AppModelType>);
}

export function updateDoc<AppModelType, DbModelType extends DocumentData>(
  reference: DocumentReference<AppModelType, DbModelType>,
  data: UpdateData<DbModelType>
): Promise<void> {
  return rawUpdateDoc(reference, sanitizeFirestoreData(data));
}

export function addDoc<AppModelType, DbModelType extends DocumentData>(
  reference: CollectionReference<AppModelType, DbModelType>,
  data: WithFieldValue<AppModelType>
): Promise<DocumentReference<AppModelType, DbModelType>> {
  return rawAddDoc(reference, sanitizeFirestoreData(data));
}

// Validate Connection to Firestore per skill constraint
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'platform_settings', 'config'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore is currently running offline or connecting.');
    }
    return false;
  }
}

// Bootstrap default platform settings if not present
export async function ensurePlatformSettings() {
  try {
    const configRef = doc(db, 'platform_settings', 'config');
    const snap = await getDoc(configRef);
    if (!snap.exists()) {
      await setDoc(configRef, {
        commissionRatePct: 5,
        minBidAdvancePct: 20,
        supportPhone: SUPER_ADMIN_PHONE,
        emergencyEscalation: '+91 98640 12845',
        maintenanceMode: false,
        allowedVehicleTypes: 'Tata Ace, Pickup 407, 14ft Canter, 19ft Container, 10-Wheeler, Trailer',
        createdAt: new Date().toISOString()
      });
    }
  } catch {
    // Graceful fallback if permission rules initialize first
  }
}

// Safe no-op helpers that avoid loading external Google reCAPTCHA scripts
export function initRecaptchaVerifier(_containerId?: string): any {
  return {
    verify: async () => 'verified',
    clear: () => {}
  };
}

export function clearRecaptchaVerifier(_containerId?: string): void {
  // no-op
}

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
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email ? '[REDACTED]' : null,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email ? '[REDACTED]' : null,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  fbSignOut,
  onAuthStateChanged,
  doc,
  getDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
  orderBy,
  serverTimestamp,
  runTransaction,
  writeBatch
};
