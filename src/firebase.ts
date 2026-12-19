import { initializeApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  GoogleAuthProvider,
  User,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  signOut
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  collection,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  increment,
  serverTimestamp,
  query,
  where,
  runTransaction,
  onSnapshot,
  Timestamp,
  type DocumentReference,
  type DocumentData,
  type DocumentSnapshot
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  Product,
  Order,
  MicroJob,
  Transaction,
  UserAccount,
  TaskProofSubmission,
  WithdrawalRequest,
  FeedbackItem,
  SupportMessageItem,
  GiftCode,
  AdsConfig,
  AdBoxKey,
  TaskAdSlotKey,
  AiSupportProvider,
  AiSupportAdminConfig,
  MicroJobProofItem
} from './types';
import { buildDeterministicProofId } from './utils/proofHelpers';
import {
  computeDeviceFingerprintHash,
  detectAutomationOrBotIndicators,
  getOrCreatePersistentDeviceMarkerId,
  getPendingReferralCode,
  clearPendingReferralCode,
  readKnownLocalAccounts,
  recordKnownLocalAccount,
  readLastLocalSignupMs,
  recordLastLocalSignupMs,
  sanitizeReferralIdentifier
} from './utils/referralSecurity';
import {
  DAILY_TASK_LIMIT,
  DailyTaskCounters,
  getTodayLocalDateKey,
  normalizeDailyCounters
} from './utils/dailyTaskLimits';

// Initialize Firebase App, Firestore (with provisioned named database ID & auto-detected transport), and Auth
const app = initializeApp(firebaseConfig);
function createFirestoreClient() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createFirestoreClient();
export const auth = getAuth(app);
export const authPersistenceReady: Promise<void> = setPersistence(
  auth,
  browserSessionPersistence
).catch(() => {});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mdmehadih181@gmail.com';

export function isAuthorizedAdminUser(fbUser: User | null = auth.currentUser): boolean {
  if (!fbUser) return false;
  const isGoogleUser = Boolean(fbUser.providerData?.some(p => p.providerId === 'google.com'));
  if (!fbUser.emailVerified && !isGoogleUser) return false;
  return (fbUser.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
}

export function assertAuthorizedAdmin(): User {
  const fbUser = auth.currentUser;
  if (!isAuthorizedAdminUser(fbUser)) {
    throw new Error(
      `অননুমোদিত প্রবেশাধিকার! শুধুমাত্র নির্ধারিত অ্যাডমিন জিমেইল (${BOOTSTRAPPED_ADMIN_EMAIL}) দিয়ে লগইন করলে এটি করা যাবে।`
    );
  }
  return fbUser!;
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('failed to get document because the client is offline')
  );
}

async function getDocWithOfflineRetry(
  ref: DocumentReference<DocumentData>
): Promise<DocumentSnapshot<DocumentData>> {
  try {
    return await getDoc(ref);
  } catch (firstErr) {
    if (!isOfflineOrUnavailableError(firstErr)) {
      throw firstErr;
    }
    try {
      await new Promise(resolve => setTimeout(resolve, 450));
      return await getDoc(ref);
    } catch (retryErr) {
      if (isOfflineOrUnavailableError(retryErr)) {
        try {
          return await getDocFromCache(ref);
        } catch {
          throw retryErr;
        }
      }
      throw retryErr;
    }
  }
}

// Validate connection to Firestore on boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// ============================================================================
// DEFENSIVE PAYLOAD SANITIZATION & IMAGE COMPRESSION HELPERS
// ============================================================================
export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

function truncateStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export async function compressProductImage(rawImage: string): Promise<string> {
  const trimmed = rawImage.trim();
  if (!trimmed.startsWith('data:image/') || trimmed.length <= 140000) {
    return trimmed.slice(0, 179000);
  }

  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const tryCompress = (maxDim: number, quality: number): string => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.max(1, Math.round((height * maxDim) / width));
              width = maxDim;
            } else {
              width = Math.max(1, Math.round((width * maxDim) / height));
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', quality);
        };

        let compressed = tryCompress(640, 0.72);
        if (compressed.length > 170000) {
          compressed = tryCompress(520, 0.55);
        }
        if (compressed.length > 170000) {
          compressed = tryCompress(380, 0.45);
        }
        resolve(compressed || trimmed.slice(0, 179000));
      } catch {
        resolve(trimmed.slice(0, 179000));
      }
    };
    img.onerror = () => resolve(trimmed.slice(0, 179000));
    img.src = trimmed;
  });
}

// ============================================================================
// PENDING SIGNUP PROFILE HELPER (PRESERVES NAME/PHONE ACROSS MOBILE EMAIL LINK VERIFICATION)
// ============================================================================
const PENDING_SIGNUP_STORAGE_KEY = 'microearnbd_pending_signup_profile';

export function savePendingSignupProfile(data: { email: string; name: string; phone: string }): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(
      PENDING_SIGNUP_STORAGE_KEY,
      JSON.stringify({
        email: data.email.trim().toLowerCase(),
        name: data.name.trim(),
        phone: data.phone.replace(/[^0-9+-]/g, '').slice(0, 20),
        savedAt: Date.now()
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function readPendingSignupProfile(email?: string | null): { name?: string; phone?: string } | null {
  try {
    if (typeof window === 'undefined' || !email) return null;
    const raw = localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: string; name?: string; phone?: string; savedAt?: number };
    if (!parsed?.email || parsed.email.toLowerCase() !== email.trim().toLowerCase()) {
      return null;
    }
    return {
      name: parsed.name || undefined,
      phone: parsed.phone || undefined
    };
  } catch {
    return null;
  }
}

export function clearPendingSignupProfile(): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

// ============================================================================
// GOOGLE AUTH REDIRECT, WEBVIEW & ERROR HELPERS
// ============================================================================
const PENDING_GOOGLE_REDIRECT_KEY = 'microearnbd_google_redirect_pending';
const GOOGLE_REDIRECT_TTL_MS = 3 * 60 * 1000;

export interface PendingGoogleRedirectState {
  mode: 'login' | 'signup';
  name?: string;
  phone?: string;
  guestCoins?: number;
  startedAt: number;
}

export function isEmbeddedWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Telegram|WhatsApp|Snapchat|TikTok|BytedanceWebview/i.test(
      ua
    ) || /; wv\)/i.test(ua)
  );
}

export function savePendingGoogleRedirectState(
  data: Omit<PendingGoogleRedirectState, 'startedAt'>
): void {
  const payload: PendingGoogleRedirectState = {
    mode: data.mode,
    name: data.name?.trim() || undefined,
    phone: data.phone?.replace(/[^0-9+-]/g, '').slice(0, 20) || undefined,
    guestCoins: typeof data.guestCoins === 'number' ? Math.max(0, Math.floor(data.guestCoins)) : 0,
    startedAt: Date.now()
  };
  const serialized = JSON.stringify(payload);
  try {
    sessionStorage.setItem(PENDING_GOOGLE_REDIRECT_KEY, serialized);
  } catch {
    // Ignore sessionStorage restrictions
  }
  try {
    localStorage.setItem(PENDING_GOOGLE_REDIRECT_KEY, serialized);
  } catch {
    // Ignore localStorage restrictions
  }
}

export function peekPendingGoogleRedirectState(): PendingGoogleRedirectState | null {
  try {
    const raw =
      (typeof sessionStorage !== 'undefined' &&
        sessionStorage.getItem(PENDING_GOOGLE_REDIRECT_KEY)) ||
      (typeof localStorage !== 'undefined' &&
        localStorage.getItem(PENDING_GOOGLE_REDIRECT_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingGoogleRedirectState;
    if (!parsed || typeof parsed.startedAt !== 'number') return null;
    if (Date.now() - parsed.startedAt > GOOGLE_REDIRECT_TTL_MS) {
      clearPendingGoogleRedirectState();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingGoogleRedirectState(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
    }
  } catch {
    // Ignore
  }
}

export function formatFirebaseAuthErrorMessage(err: unknown, isBn: boolean): string {
  const code = (err as { code?: string })?.code || '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lowerMsg = rawMsg.toLowerCase();

  if (rawMsg === 'DUPLICATE_EMAIL_ACCOUNT' || code === 'auth/email-already-in-use') {
    return isBn
      ? 'এই ইমেইল ঠিকানা দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা হয়েছে। অনুগ্রহ করে লগইন করুন অথবা অন্য ইমেইল ব্যবহার করুন।'
      : 'An account is already registered with this email address. Please sign in or use another email.';
  }
  if (rawMsg === 'DUPLICATE_PHONE_ACCOUNT') {
    return isBn
      ? 'এই মোবাইল নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট নিবন্ধিত রয়েছে। একটি মোবাইল নম্বর দিয়ে সর্বোচ্চ ১টি অ্যাকাউন্টই খোলা যাবে।'
      : 'An account is already registered with this phone number. Maximum 1 account per phone number.';
  }
  if (code === 'auth/user-not-found') {
    return isBn
      ? 'এই ইমেইল ঠিকানায় কোনো অ্যাকাউন্ট পাওয়া যায়নি। সঠিক ইমেইল দিন অথবা নতুন অ্যাকাউন্ট রেজিস্টার করুন।'
      : 'No account found for this email address. Please check or sign up.';
  }
  if (code === 'auth/wrong-password') {
    return isBn
      ? 'পাসওয়ার্ডটি ভুল হয়েছে! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিয়ে আবার চেষ্টা করুন।'
      : 'Incorrect password! Please enter the right password and try again.';
  }
  if (code === 'auth/user-disabled') {
    return isBn
      ? 'এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে। সাপোর্টে যোগাযোগ করুন।'
      : 'This account has been disabled. Please contact support.';
  }
  if (code === 'auth/weak-password') {
    return isBn
      ? 'নিরাপত্তার স্বার্থে পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!'
      : 'Password must be at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return isBn ? 'সঠিক জিমেইল / ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return isBn
      ? 'অতিরিক্ত অনুরোধের কারণে সাময়িকভাবে লগইন সীমিত করা হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।'
      : 'Too many failed attempts. Please try again later.';
  }
  if (code === 'auth/operation-not-allowed') {
    return isBn
      ? 'ক্লাউড অথেনটিকেশন সেটিংস থেকে Google বা Email/Password সাইন-ইন চালু করুন।'
      : 'Please enable Google or Email/Password sign-in in Cloud Auth settings.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/redirect-cancelled-by-user') {
    return isBn
      ? 'গুগল লগইন পপআপ সম্পন্ন হওয়ার আগেই বন্ধ হয়ে গেছে। আবার চেষ্টা করুন।'
      : 'Google sign-in was closed before completion. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return isBn
      ? 'ব্রাউজার পপআপ ব্লক করেছে! অনুগ্রহ করে ব্রাউজারের পপআপ অনুমতি দিন অথবা ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।'
      : 'Popup blocked by browser. Please allow popups or sign in with Email & Password.';
  }
  if (code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
    return isBn
      ? 'এই ব্রাউজার বা অ্যাপের ভেতরের WebView Google লগইন সাপোর্ট করছে না। অনুগ্রহ করে Chrome বা Safari ব্রাউজারে ওপেন করুন অথবা ইমেইল-পাসওয়ার্ড ব্যবহার করুন।'
      : 'This browser or in-app WebView does not support Google Sign-In storage. Please open in Chrome/Safari or use Email & Password.';
  }
  if (code === 'auth/missing-initial-state' || code === 'auth/no-auth-event') {
    return isBn
      ? 'ব্রাউজারের থার্ড-পার্টি কুকি/সেশন ব্লক থাকার কারণে Google রিডাইরেক্ট সম্পন্ন হয়নি। অনুগ্রহ করে Chrome/Safari-তে পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।'
      : 'Google redirect state was cleared by browser privacy/cookie blocking. Please allow popups in Chrome/Safari or use Email & Password.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return isBn
      ? `এই ডোমেইন (${host}) অনুমোদিত নয়। অনুমোদিত ডোমেইন তালিকায় "${host}" যুক্ত করুন।`
      : `Domain (${host}) is not listed in Authorized domains.`;
  }
  if (code === 'auth/network-request-failed') {
    return isBn
      ? 'ইন্টারনেট সংযোগে সমস্যা হয়েছে। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।'
      : 'Network error. Please check your internet connection and try again.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return isBn
      ? 'এই জিমেইলে অন্য লগইন পদ্ধতি (ইমেইল/পাসওয়ার্ড) ব্যবহৃত হয়েছে। অনুগ্রহ করে সেই পদ্ধতিতে লগইন করুন।'
      : 'An account already exists with this email using another sign-in method.';
  }
  if (lowerMsg.includes('disallowed_useragent') || lowerMsg.includes('useragent')) {
    return isBn
      ? 'ইন-অ্যাপ ব্রাউজার থেকে Google লগইন অনুমোদিত নয়। অনুগ্রহ করে মেনু থেকে "Open in Chrome / Safari" দিয়ে লগইন করুন।'
      : 'Google blocks Sign-In inside in-app WebViews. Please open this page in Chrome or Safari.';
  }
  if (lowerMsg.includes('missing or insufficient permissions') || lowerMsg.includes('permission-denied')) {
    return isBn
      ? 'তথ্য সংরক্ষণ করতে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে পেজ রিফ্রেশ করে আবার চেষ্টা করুন।'
      : 'Could not save user profile due to a permission check. Please refresh and try again.';
  }
  if (isOfflineOrUnavailableError(err)) {
    return isBn
      ? 'সার্ভারের সাথে সংযোগ বিচ্ছিন্ন রয়েছে। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
      : 'Database is temporarily offline. Please check your connection and try again.';
  }
  return isBn
    ? 'অথেনটিকেশন সম্পন্ন করা যায়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।'
    : 'Authentication failed. Please verify your details and try again.';
}

// ============================================================================
// UNIQUE EMAIL & PHONE REGISTRY (MAX 1 ACCOUNT PER EMAIL & 1 PER PHONE)
// ============================================================================
export function normalizeUniqueEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function normalizeUniquePhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    return '0' + digits.slice(3);
  }
  return digits;
}

async function hashUniqueIdentifier(prefix: 'email' | 'phone', normalizedValue: string): Promise<string> {
  const input = `${prefix}:${normalizedValue}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return `${prefix}_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export async function checkUniqueAccountAvailability(
  email: string,
  phone: string
): Promise<{ emailTaken: boolean; phoneTaken: boolean }> {
  const normEmail = normalizeUniqueEmail(email);
  const normPhone = normalizeUniquePhone(phone);

  let emailTaken = false;
  let phoneTaken = false;

  if (normEmail) {
    try {
      const emailKey = await hashUniqueIdentifier('email', normEmail);
      const emailSnap = await getDoc(doc(db, 'emailRegistry', emailKey));
      emailTaken = emailSnap.exists();
    } catch {
      emailTaken = false;
    }
  }

  if (normPhone && normPhone.length >= 6) {
    try {
      const phoneKey = await hashUniqueIdentifier('phone', normPhone);
      const phoneSnap = await getDoc(doc(db, 'phoneRegistry', phoneKey));
      phoneTaken = phoneSnap.exists();
    } catch {
      phoneTaken = false;
    }
  }

  return { emailTaken, phoneTaken };
}

export async function checkEmailExistsInRegistry(email: string): Promise<boolean | null> {
  const normEmail = normalizeUniqueEmail(email);
  if (!normEmail) return false;
  try {
    const emailKey = await hashUniqueIdentifier('email', normEmail);
    const snap = await getDoc(doc(db, 'emailRegistry', emailKey));
    return snap.exists();
  } catch {
    return null;
  }
}

async function registerUserUniqueIdentifiers(
  uid: string,
  email: string,
  phone: string,
  enforcePhoneUniqueness = false
): Promise<void> {
  const normEmail = normalizeUniqueEmail(email);
  const normPhone = normalizeUniquePhone(phone);

  if (normEmail) {
    try {
      const emailKey = await hashUniqueIdentifier('email', normEmail);
      const emailRef = doc(db, 'emailRegistry', emailKey);
      const emailSnap = await getDoc(emailRef);
      if (!emailSnap.exists()) {
        await setDoc(emailRef, {
          id: emailKey,
          uid,
          createdAt: serverTimestamp()
        });
      }
    } catch {
      // Ignore non-fatal registry backfill errors
    }
  }

  if (normPhone && normPhone.length >= 6) {
    const phoneKey = await hashUniqueIdentifier('phone', normPhone);
    const phoneRef = doc(db, 'phoneRegistry', phoneKey);
    const phoneSnap = await getDoc(phoneRef);
    if (phoneSnap.exists()) {
      if (enforcePhoneUniqueness && phoneSnap.data()?.uid !== uid) {
        throw new Error('DUPLICATE_PHONE_ACCOUNT');
      }
    } else {
      try {
        await setDoc(phoneRef, {
          id: phoneKey,
          uid,
          createdAt: serverTimestamp()
        });
      } catch (err) {
        if (enforcePhoneUniqueness) {
          throw err;
        }
      }
    }
  }
}

let legacyRegistrySyncedThisSession = false;

export async function syncLegacyUniqueRegistriesForAdmin(usersList: UserAccount[]): Promise<void> {
  if (legacyRegistrySyncedThisSession) {
    return;
  }
  if (!auth.currentUser || !isAuthorizedAdminUser(auth.currentUser)) {
    return;
  }
  legacyRegistrySyncedThisSession = true;
  try {
    for (const u of usersList) {
      if (!u.id) continue;
      if (u.email || u.phone) {
        await registerUserUniqueIdentifiers(u.id, u.email || '', u.phone || '', false);
      }
    }
  } catch {
    legacyRegistrySyncedThisSession = false;
  }
}

// ============================================================================
// USER PROFILE + ISOLATED PII ATOMIC BOOTSTRAP & READ (DEDUPLICATED PER UID)
// ============================================================================
const inFlightProfileSyncs = new Map<string, Promise<UserAccount | null>>();

async function ensureFirestoreUserProfileInternal(
  fbUser: User,
  extra?: { name?: string; phone?: string; guestCoins?: number; referredBy?: string }
): Promise<UserAccount | null> {
  const uid = sanitizeId(fbUser.uid);
  const userPath = `users/${uid}`;
  const piiPath = `users/${uid}/private/pii`;

  // Google users are pre-verified; Email/Password accounts require verification
  const isGoogleUser = Boolean(fbUser.providerData?.some(p => p.providerId === 'google.com'));
  if (!fbUser.emailVerified && !isGoogleUser) {
    return null;
  }

  // Ensure fresh Firebase ID token is ready for Firestore security rules
  try {
    await fbUser.getIdToken();
  } catch {
    // Continue; token may still be cached
  }

  let profileSnap;
  try {
    profileSnap = await getDocWithOfflineRetry(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const isBootstrappedAdmin =
    (Boolean(fbUser.emailVerified) || isGoogleUser) &&
    (fbUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const pendingSignup = readPendingSignupProfile(fbUser.email);
  const resolvedExtraName = extra?.name || pendingSignup?.name;
  const resolvedExtraPhone = extra?.phone || pendingSignup?.phone;

  if (!profileSnap.exists()) {
    const safeName = truncateStr(
      resolvedExtraName || fbUser.displayName || fbUser.email?.split('@')[0] || 'MicroEarn Member',
      100,
      'MicroEarn Member'
    );
    const safeEmail = truncateStr(fbUser.email || 'user@microearnbd.com', 160, 'user@microearnbd.com');
    const cleanPhone = (resolvedExtraPhone || '').replace(/[^0-9+-]/g, '').slice(0, 20);
    const initialCoins = Math.min(5000, Math.max(0, Math.floor(extra?.guestCoins || 0)));
    const joinedDate =
      'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    const refCode = uid.slice(0, 8).toUpperCase();
    const rawStoredRef = extra?.referredBy || getPendingReferralCode();
    const cleanRefInput = sanitizeReferralIdentifier(rawStoredRef);

    let resolvedReferrer: { referrerId: string; referrerName: string } | null = null;
    if (cleanRefInput && cleanRefInput !== refCode && cleanRefInput !== uid) {
      resolvedReferrer = await resolveReferrerLookup(cleanRefInput, uid, refCode);
    }
    const validReferrerId = resolvedReferrer ? resolvedReferrer.referrerId : '';
    const startingBalance = 0;

    const normEmail = normalizeUniqueEmail(safeEmail);
    const normPhone = normalizeUniquePhone(cleanPhone);
    const emailKey = normEmail ? await hashUniqueIdentifier('email', normEmail) : '';
    const phoneKey = normPhone && normPhone.length >= 6 ? await hashUniqueIdentifier('phone', normPhone) : '';

    let emailRegistryExistsForSameUid = false;
    let phoneRegistryExistsForSameUid = false;

    if (emailKey) {
      try {
        const eSnap = await getDoc(doc(db, 'emailRegistry', emailKey));
        if (eSnap.exists()) {
          if (eSnap.data()?.uid !== uid) {
            throw new Error('DUPLICATE_EMAIL_ACCOUNT');
          }
          emailRegistryExistsForSameUid = true;
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_EMAIL_ACCOUNT') throw err;
      }
    }

    if (phoneKey) {
      try {
        const pSnap = await getDoc(doc(db, 'phoneRegistry', phoneKey));
        if (pSnap.exists()) {
          if (pSnap.data()?.uid !== uid) {
            throw new Error('DUPLICATE_PHONE_ACCOUNT');
          }
          phoneRegistryExistsForSameUid = true;
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_PHONE_ACCOUNT') throw err;
      }
    }

    const createProfilePayload = () => {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), {
        uid,
        name: safeName,
        role: isBootstrappedAdmin ? 'admin' : 'user',
        balance: startingBalance,
        pendingEscrowBalance: 0,
        coins: initialCoins,
        memberTier: isBootstrappedAdmin ? 'মাস্টার অ্যাডমিন' : 'ভেরিফাইড মেম্বার',
        isBlocked: false,
        joinedDate: truncateStr(joinedDate, 80, 'আজ'),
        referralCode: refCode,
        referredBy: validReferrerId,
        referralsCount: 0,
        referralEarnings: 0,
        availableSpins: 0,
        spinState: 'idle',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, 'users', uid, 'private', 'pii'), {
        uid,
        email: safeEmail,
        phone: cleanPhone,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      if (emailKey && !emailRegistryExistsForSameUid) {
        batch.set(doc(db, 'emailRegistry', emailKey), {
          id: emailKey,
          uid,
          createdAt: serverTimestamp()
        });
      }
      if (phoneKey && !phoneRegistryExistsForSameUid) {
        batch.set(doc(db, 'phoneRegistry', phoneKey), {
          id: phoneKey,
          uid,
          createdAt: serverTimestamp()
        });
      }
      if (initialCoins > 0) {
        const initCoinTxId = sanitizeId(`TX-COIN-INIT-${uid.slice(0, 12).toUpperCase()}`);
        batch.set(doc(db, 'transactions', initCoinTxId), {
          id: initCoinTxId,
          userId: uid,
          type: 'coin_reward',
          title: truncateStr(`টাস্ক কয়েন ব্যালেন্স (+${initialCoins} কয়েন)`, 240),
          amount: initialCoins,
          date: truncateStr(joinedDate, 80, 'আজ'),
          status: 'completed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      return batch.commit();
    };

    try {
      await createProfilePayload();
      clearPendingSignupProfile();
      await ensureUserReferralCodeMapping(uid, refCode, safeName);
      await processNewUserReferralAttribution(uid, safeName, resolvedReferrer);
      clearPendingReferralCode();

      return {
        id: uid,
        name: safeName,
        phone: cleanPhone,
        email: safeEmail,
        role: isBootstrappedAdmin ? 'admin' : 'user',
        balance: startingBalance,
        pendingEscrowBalance: 0,
        coins: initialCoins,
        memberTier: isBootstrappedAdmin ? 'মাস্টার অ্যাডমিন' : 'ভেরিফাইড মেম্বার',
        isBlocked: false,
        joinedDate,
        referralCode: refCode,
        referredBy: validReferrerId,
        referralsCount: 0,
        referralEarnings: 0,
        availableSpins: 0,
        spinState: 'idle'
      };
    } catch (firstErr) {
      // Handle race condition if another tab/listener created the doc concurrently, or token propagation delay
      const code = (firstErr as { code?: string })?.code || '';
      if (code === 'permission-denied' || code === 'already-exists') {
        try {
          const existingSnap = await getDocWithOfflineRetry(doc(db, 'users', uid));
          if (existingSnap.exists()) {
            profileSnap = existingSnap;
          } else {
            await fbUser.getIdToken(true);
            await new Promise(resolve => setTimeout(resolve, 250));
            await createProfilePayload();
            clearPendingSignupProfile();
            await ensureUserReferralCodeMapping(uid, refCode, safeName);
            await processNewUserReferralAttribution(uid, safeName, resolvedReferrer);
            clearPendingReferralCode();
            return {
              id: uid,
              name: safeName,
              phone: cleanPhone,
              email: safeEmail,
              role: isBootstrappedAdmin ? 'admin' : 'user',
              balance: startingBalance,
              pendingEscrowBalance: 0,
              coins: initialCoins,
              memberTier: isBootstrappedAdmin ? 'মাস্টার অ্যাডমিন' : 'ভেরিফাইড মেম্বার',
              isBlocked: false,
              joinedDate,
              referralCode: refCode,
              referredBy: validReferrerId,
              referralsCount: 0,
              referralEarnings: 0,
              availableSpins: 0,
              spinState: 'idle'
            };
          }
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.CREATE, userPath);
        }
      } else {
        handleFirestoreError(firstErr, OperationType.CREATE, userPath);
      }
    }
  }

  const profileData = profileSnap.data()!;
  let email = fbUser.email || '';
  let phone = resolvedExtraPhone || '';

  try {
    const piiRef = doc(db, 'users', uid, 'private', 'pii');
    const piiSnap = await getDocWithOfflineRetry(piiRef);
    if (piiSnap.exists()) {
      const pii = piiSnap.data();
      email = (pii.email as string) || email;
      phone = (pii.phone as string) || phone;

      // Update phone if provided on login/signup and previously empty
      if (resolvedExtraPhone && !pii.phone) {
        const cleanPhone = resolvedExtraPhone.replace(/[^0-9+-]/g, '').slice(0, 20);
        await registerUserUniqueIdentifiers(uid, email, cleanPhone, true);
        await updateDoc(piiRef, {
          phone: cleanPhone,
          email: truncateStr(email || 'user@microearnbd.com', 160, 'user@microearnbd.com'),
          updatedAt: serverTimestamp()
        });
        phone = cleanPhone;
      }
      clearPendingSignupProfile();
    } else {
      const safeEmail = truncateStr(email || 'user@microearnbd.com', 160, 'user@microearnbd.com');
      const cleanPhone = (resolvedExtraPhone || '').replace(/[^0-9+-]/g, '').slice(0, 20);
      await registerUserUniqueIdentifiers(uid, safeEmail, cleanPhone, Boolean(cleanPhone));
      await setDoc(piiRef, {
        uid,
        email: safeEmail,
        phone: cleanPhone,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      email = safeEmail;
      phone = cleanPhone;
      clearPendingSignupProfile();
    }
  } catch (error) {
    if (error instanceof Error && (error.message === 'DUPLICATE_PHONE_ACCOUNT' || error.message === 'DUPLICATE_EMAIL_ACCOUNT')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, piiPath);
  }

  const existingName = (profileData.name as string) || fbUser.displayName || 'Member';
  const existingRefCode = (profileData.referralCode as string) || uid.slice(0, 8).toUpperCase();
  clearPendingReferralCode();
  recordKnownLocalAccount(uid);
  void ensureUserReferralCodeMapping(uid, existingRefCode, existingName);
  void registerUserUniqueIdentifiers(uid, email, phone, false).catch(() => {});

  const todayKey = getTodayLocalDateKey();
  const dailyCounters = normalizeDailyCounters(
    profileData.dailyTaskDate,
    profileData.dailyMathCount,
    profileData.dailyQuizCount,
    profileData.dailyCaptchaCount,
    todayKey
  );

  return {
    id: uid,
    name: existingName,
    phone,
    email,
    role: isBootstrappedAdmin ? 'admin' : 'user',
    balance: Number(profileData.balance || 0),
    pendingEscrowBalance: Number(profileData.pendingEscrowBalance || 0),
    coins: Number(profileData.coins || 0),
    memberTier: (profileData.memberTier as string) || 'ভেরিফাইড মেম্বার',
    isBlocked: Boolean(profileData.isBlocked),
    blockReason: profileData.blockReason as string | undefined,
    blockedAt: profileData.blockedAt as string | undefined,
    joinedDate: (profileData.joinedDate as string) || 'ভেরিফাইড',
    referralCode: existingRefCode,
    referredBy: (profileData.referredBy as string) || undefined,
    referralsCount: Number(profileData.referralsCount || 0),
    referralEarnings: Number(profileData.referralEarnings || 0),
    availableSpins: Math.max(0, Math.floor(Number(profileData.availableSpins || 0))),
    spinState: profileData.spinState === 'pending' ? 'pending' : 'idle',
    pendingSpinAtMs:
      typeof profileData.pendingSpinAt?.toMillis === 'function'
        ? profileData.pendingSpinAt.toMillis()
        : undefined,
    dailyTaskDate: dailyCounters.date,
    dailyMathCount: dailyCounters.math,
    dailyQuizCount: dailyCounters.quiz,
    dailyCaptchaCount: dailyCounters.captcha
  };
}

export async function ensureFirestoreUserProfile(
  fbUser: User,
  extra?: { name?: string; phone?: string; guestCoins?: number; referredBy?: string }
): Promise<UserAccount | null> {
  const uid = sanitizeId(fbUser.uid);
  const existing = inFlightProfileSyncs.get(uid);
  if (existing) {
    return existing;
  }

  const run = ensureFirestoreUserProfileInternal(fbUser, extra).finally(() => {
    inFlightProfileSyncs.delete(uid);
  });
  inFlightProfileSyncs.set(uid, run);
  return run;
}

// ============================================================================
// REAL-TIME GLOBAL PRODUCT OPERATIONS (ADMIN -> LIVE TO ALL CLIENTS)
// ============================================================================
export async function createFirestoreProduct(product: Product): Promise<void> {
  const adminUser = assertAuthorizedAdmin();
  const currentUid = adminUser.uid;

  const id = sanitizeId(product.id || `prod-${Date.now()}`);
  const path = `products/${id}`;
  const compressedImage = await compressProductImage(product.image);
  const safeFeatures = (product.features || [])
    .map(f => truncateStr(f, 120))
    .filter(Boolean)
    .slice(0, 15);

  const payload: Record<string, unknown> = {
    id,
    title: truncateStr(product.title, 200, 'পণ্য'),
    titleEn: truncateStr(product.titleEn || product.title, 200, 'Product'),
    category: truncateStr(product.category, 64, 'general'),
    customerPrice: Math.max(1, Math.min(10000000, Number(product.customerPrice) || 100)),
    commission: Math.max(0, Math.min(1000000, Number(product.commission) || 0)),
    deliveryChargeInside: Math.max(0, Math.min(10000, Number(product.deliveryChargeInside ?? 60))),
    deliveryChargeOutside: Math.max(0, Math.min(10000, Number(product.deliveryChargeOutside ?? 120))),
    image: compressedImage,
    description: truncateStr(
      product.description,
      2000,
      'অফিসিয়াল হোলসেল প্রোডাক্ট। ক্যাশ অন ডেলিভারি সুবিধা ও জিরো রিস্কে কমিশন।'
    ),
    features: safeFeatures.length > 0 ? safeFeatures : ['অরিজিনাল ও অথেনটিক'],
    status: 'published',
    authorId: sanitizeId(currentUid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (typeof product.regularPrice === 'number') payload.regularPrice = product.regularPrice;
  if (typeof product.rating === 'number') payload.rating = Math.min(5, Math.max(0, product.rating));
  if (typeof product.soldCount === 'number') payload.soldCount = Math.max(0, Math.floor(product.soldCount));
  if (typeof product.stock === 'number') payload.stock = Math.max(0, Math.floor(product.stock));
  if (product.supplier) payload.supplier = truncateStr(product.supplier, 120);

  try {
    await setDoc(doc(db, 'products', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreProduct(product: Product): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(product.id);
  const path = `products/${id}`;
  const compressedImage = await compressProductImage(product.image);
  const safeFeatures = (product.features || [])
    .map(f => truncateStr(f, 120))
    .filter(Boolean)
    .slice(0, 15);

  const updates: Record<string, unknown> = {
    title: truncateStr(product.title, 200, 'পণ্য'),
    titleEn: truncateStr(product.titleEn || product.title, 200, 'Product'),
    category: truncateStr(product.category, 64, 'general'),
    customerPrice: Math.max(1, Math.min(10000000, Number(product.customerPrice) || 100)),
    commission: Math.max(0, Math.min(1000000, Number(product.commission) || 0)),
    deliveryChargeInside: Math.max(0, Math.min(10000, Number(product.deliveryChargeInside ?? 60))),
    deliveryChargeOutside: Math.max(0, Math.min(10000, Number(product.deliveryChargeOutside ?? 120))),
    image: compressedImage,
    description: truncateStr(
      product.description,
      2000,
      'অফিসিয়াল হোলসেল প্রোডাক্ট। ক্যাশ অন ডেলিভারি সুবিধা।'
    ),
    features: safeFeatures.length > 0 ? safeFeatures : ['অরিজিনাল ও অথেনটিক'],
    status: 'published',
    updatedAt: serverTimestamp()
  };

  try {
    await updateDoc(doc(db, 'products', id), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreProduct(productId: string): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(productId);
  const path = `products/${id}`;
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// USER WALLET, COINS, WITHDRAWALS, SPIN & ADMIN USER MANAGEMENT (ATOMIC)
// ============================================================================
function assertFinitePositive(val: unknown, min: number, max: number, label: string): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new Error(`${label} অবৈধ বা নির্ধারিত সীমার বাইরে!`);
  }
  return num;
}

export function normalizeTransactionId(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);
}

function extractProofTrxIds(
  proofText: string,
  proofEntries?: TaskProofSubmission['proofEntries']
): string[] {
  const seen = new Set<string>();

  if (Array.isArray(proofEntries)) {
    for (const entry of proofEntries) {
      if (entry && entry.type === 'trxId' && typeof entry.value === 'string') {
        const normalized = normalizeTransactionId(entry.value);
        if (normalized.length >= 4) {
          seen.add(normalized);
        }
      }
    }
  }

  const lineMatches = (proofText || '').matchAll(/\[(?:trx\s*id|transaction\s*id|লেনদেন\s*trxid|ট্রানজেকশন[^\]]*)\]\s*:\s*([^\n\r]+)/gi);
  for (const m of lineMatches) {
    if (m[1]) {
      const normalized = normalizeTransactionId(m[1]);
      if (normalized.length >= 4) {
        seen.add(normalized);
      }
    }
  }

  return Array.from(seen).slice(0, 4);
}

/**
 * Client-side pre-check against the global permanent TrxID lock collection.
 * Always paired with an atomic server-side Firestore transaction check on write.
 */
export async function checkTransactionIdAlreadyUsed(rawTrxId: string): Promise<boolean> {
  const normalized = normalizeTransactionId(rawTrxId);
  if (!normalized || normalized.length < 4 || !auth.currentUser) {
    return false;
  }
  try {
    const snap = await getDoc(doc(db, 'usedTransactionIds', normalized));
    return snap.exists();
  } catch {
    return false;
  }
}

function sanitizeRequiredProofs(raw: unknown): MicroJobProofItem[] {
  if (!Array.isArray(raw)) return [];
  const result: MicroJobProofItem[] = [];
  for (let i = 0; i < raw.length && result.length < 8; i++) {
    const item = raw[i] as Partial<MicroJobProofItem> | undefined;
    if (!item || typeof item.label !== 'string') continue;
    const label = truncateStr(item.label, 200);
    if (!label) continue;
    const type: MicroJobProofItem['type'] =
      item.type === 'image' ? 'image' : item.type === 'trxId' ? 'trxId' : 'text';
    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `proof-${result.length + 1}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `proof-${result.length + 1}`;
    result.push({ id: safeId, label, type });
  }
  return result;
}

export function subscribeUserFavorites(
  uid: string,
  onData: (productIds: string[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const favCol = collection(db, 'users', safeUid, 'favorites');
  const q = query(favCol, where('userId', '==', safeUid));
  return onSnapshot(
    q,
    snapshot => {
      const ids: string[] = [];
      snapshot.forEach(d => {
        const pid = String(d.data()?.productId || d.id || '').trim();
        if (pid) ids.push(pid);
      });
      onData(ids);
    },
    err => {
      if (onError) onError(err);
      else console.warn('Favorites subscription warning:', err);
    }
  );
}

export async function toggleUserFavorite(
  uid: string,
  productId: string,
  currentlyFavorited: boolean
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('ফেভারিট সেভ করতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত ফেভারিট অনুরোধ!');
  }
  const safeProductId = sanitizeId(productId);
  const favRef = doc(db, 'users', safeUid, 'favorites', safeProductId);
  try {
    if (currentlyFavorited) {
      await deleteDoc(favRef);
      return false;
    }
    await setDoc(favRef, {
      productId: safeProductId,
      userId: safeUid,
      createdAt: serverTimestamp()
    });
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      currentlyFavorited ? OperationType.DELETE : OperationType.CREATE,
      `users/${safeUid}/favorites/${safeProductId}`
    );
  }
}

export async function incrementFirestoreUserCoins(
  uid: string,
  source: 'math' | 'quiz' | 'captcha' = 'math',
  todayKey: string = getTodayLocalDateKey(),
  isCorrect = true,
  attemptId?: string
): Promise<DailyTaskCounters> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('কয়েন সংগ্রহ করতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত অ্যাকাউন্ট অনুরোধ!');
  }
  const safeTodayKey = /^\d{4}-\d{2}-\d{2}$/.test(todayKey) ? todayKey : getTodayLocalDateKey();
  const rawClaimId =
    attemptId && attemptId.trim().length > 0
      ? attemptId.trim()
      : `${source}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const claimId = sanitizeId(rawClaimId);
  const userRef = doc(db, 'users', safeUid);
  const claimRef = doc(db, 'users', safeUid, 'taskClaims', claimId);
  const txId = sanitizeId(`TX-CLM-${claimId.slice(-24)}`);
  const txRef = doc(db, 'transactions', txId);
  const taskTitle =
    source === 'quiz'
      ? 'কুইজ জব কয়েন (+২০ কয়েন)'
      : source === 'captcha'
        ? 'ক্যাপচা সমাধান কয়েন (+২০ কয়েন)'
        : 'ম্যাথ টাস্ক কয়েন (+২০ কয়েন)';
  const path = `users/${safeUid}`;
  try {
    return await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      const claimSnap = await transaction.get(claimRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      if (claimSnap.exists()) {
        throw new Error('DUPLICATE_TASK_CLAIM');
      }
      const data = userSnap.data();
      if (data.isBlocked) {
        throw new Error('USER_BLOCKED');
      }
      const currCoins = Math.floor(Number(data.coins || 0));
      if (!Number.isFinite(currCoins) || currCoins < 0) {
        throw new Error('INVALID_COINS');
      }

      const currentCounters = normalizeDailyCounters(
        data.dailyTaskDate,
        data.dailyMathCount,
        data.dailyQuizCount,
        data.dailyCaptchaCount,
        safeTodayKey
      );
      const activeCount =
        source === 'quiz'
          ? currentCounters.quiz
          : source === 'captcha'
            ? currentCounters.captcha
            : currentCounters.math;

      if (activeCount >= DAILY_TASK_LIMIT) {
        throw new Error(`DAILY_LIMIT_REACHED:${source}`);
      }

      const nextCounters: DailyTaskCounters = {
        date: safeTodayKey,
        math: source === 'math' ? currentCounters.math + 1 : currentCounters.math,
        quiz: source === 'quiz' ? currentCounters.quiz + 1 : currentCounters.quiz,
        captcha: source === 'captcha' ? currentCounters.captcha + 1 : currentCounters.captcha
      };

      const coinsAwarded = isCorrect ? 20 : 0;
      const nextCoins = currCoins + coinsAwarded;

      transaction.set(claimRef, {
        id: claimId,
        userId: safeUid,
        source,
        isCorrect: Boolean(isCorrect),
        coinsAwarded,
        createdAt: serverTimestamp()
      });

      transaction.update(userRef, {
        coins: nextCoins,
        dailyTaskDate: safeTodayKey,
        dailyMathCount: nextCounters.math,
        dailyQuizCount: nextCounters.quiz,
        dailyCaptchaCount: nextCounters.captcha,
        updatedAt: serverTimestamp()
      });

      if (isCorrect) {
        transaction.set(txRef, {
          id: txId,
          userId: safeUid,
          type: 'coin_reward',
          title: truncateStr(taskTitle, 240),
          amount: 20,
          refId: claimId,
          date: truncateStr(
            'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
            80,
            'আজ'
          ),
          status: 'completed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      return nextCounters;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('DAILY_LIMIT_REACHED:') ||
        error.message === 'DUPLICATE_TASK_CLAIM' ||
        error.message === 'USER_BLOCKED' ||
        error.message === 'USER_NOT_FOUND' ||
        error.message === 'INVALID_COINS')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function convertFirestoreUserCoins(uid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('কয়েন কনভার্ট করতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত অ্যাকাউন্ট অনুরোধ!');
  }
  const userRef = doc(db, 'users', safeUid);
  const txId = sanitizeId(
    'TX-CNV-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900)
  );
  const txRef = doc(db, 'transactions', txId);
  const path = `users/${safeUid}`;

  try {
    await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const data = userSnap.data();
      if (data.isBlocked) {
        throw new Error('USER_BLOCKED');
      }
      const currCoins = Math.floor(Number(data.coins || 0));
      const currBal = Number(data.balance || 0);
      if (!Number.isFinite(currCoins) || currCoins < 1000) {
        throw new Error('কনভার্ট করতে নূন্যতম ১,০০০ কয়েন প্রয়োজন!');
      }
      if (!Number.isFinite(currBal) || currBal < 0) {
        throw new Error('INVALID_BALANCE');
      }
      transaction.update(userRef, {
        coins: currCoins - 1000,
        balance: Number((currBal + 1).toFixed(2)),
        updatedAt: serverTimestamp()
      });
      transaction.set(txRef, {
        id: txId,
        userId: safeUid,
        type: 'quiz_reward',
        title: 'কয়েন কনভার্ট (১,০০০ কয়েন = ৳১.০০ BDT)',
        amount: 1,
        date: truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        ),
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const SPIN_PRIZES = [5, 10, 15, 20] as const;

export function deriveSpinResultFromTimestampMs(ms: number): {
  winIndex: number;
  prizeWon: number;
} {
  const safeMs = Math.max(0, Math.floor(ms));
  const winIndex = safeMs % 4;
  return {
    winIndex,
    prizeWon: SPIN_PRIZES[winIndex]
  };
}

export async function purchaseSpinPackAtomic(
  uid: string,
  quantity: number
): Promise<{ availableSpins: number; totalCost: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('স্পিন কিনতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত অ্যাকাউন্ট অনুরোধ!');
  }

  const qty = Math.floor(Number(quantity));
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) {
    throw new Error('একসাথে ১ থেকে ৫০০টি স্পিন কেনা যাবে!');
  }
  const totalCost = qty * 10;

  const userRef = doc(db, 'users', safeUid);
  const txId = sanitizeId(
    'TX-SPIN-BUY-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900)
  );
  const txRef = doc(db, 'transactions', txId);
  const path = `users/${safeUid}`;

  try {
    return await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const data = userSnap.data();
      if (data.isBlocked) {
        throw new Error('USER_BLOCKED');
      }
      const currBal = Number(data.balance || 0);
      const currSpins = Math.max(0, Math.floor(Number(data.availableSpins || 0)));
      if (!Number.isFinite(currBal) || currBal < totalCost) {
        throw new Error('অপর্যাপ্ত ব্যালেন্স! স্পিন কিনতে পর্যাপ্ত টাকা নেই।');
      }
      const nextBal = Number((currBal - totalCost).toFixed(2));
      const nextSpins = currSpins + qty;

      transaction.update(userRef, {
        balance: nextBal,
        availableSpins: nextSpins,
        lastSpinTxId: txId,
        updatedAt: serverTimestamp()
      });
      transaction.set(txRef, {
        id: txId,
        userId: safeUid,
        type: 'spin_game',
        title: truncateStr(`স্পিন প্যাক ক্রয় (${qty}টি = -৳${totalCost})`, 240, 'স্পিন প্যাক ক্রয়'),
        amount: totalCost,
        date: truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        ),
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      return { availableSpins: nextSpins, totalCost };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function commitSpinTicketAtomic(
  uid: string
): Promise<{ winIndex: number; expectedPrize: number; remainingSpins: number; pendingSpinAtMs: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('স্পিন খেলতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত অ্যাকাউন্ট অনুরোধ!');
  }

  const userRef = doc(db, 'users', safeUid);
  const path = `users/${safeUid}`;

  try {
    const remainingSpins = await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const data = userSnap.data();
      if (data.isBlocked) {
        throw new Error('USER_BLOCKED');
      }
      if (data.spinState === 'pending') {
        throw new Error('SPIN_ALREADY_PENDING');
      }
      const currSpins = Math.max(0, Math.floor(Number(data.availableSpins || 0)));
      if (currSpins < 1) {
        throw new Error('কোনো অবশিষ্ট স্পিন নেই! আগে স্পিন ক্রয় করুন।');
      }

      const nextSpins = currSpins - 1;
      transaction.update(userRef, {
        availableSpins: nextSpins,
        spinState: 'pending',
        pendingSpinAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return nextSpins;
    });

    // Fetch server-committed timestamp so wheel lands on the exact server-derived prize
    let freshSnap;
    try {
      freshSnap = await getDocFromServer(userRef);
    } catch {
      freshSnap = await getDoc(userRef);
    }
    const tsObj = freshSnap.data()?.pendingSpinAt as { toMillis?: () => number } | undefined;
    const pendingSpinAtMs = typeof tsObj?.toMillis === 'function' ? tsObj.toMillis() : Date.now();
    const { winIndex, prizeWon } = deriveSpinResultFromTimestampMs(pendingSpinAtMs);

    return {
      winIndex,
      expectedPrize: prizeWon,
      remainingSpins,
      pendingSpinAtMs
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function settlePendingSpinAtomic(
  uid: string
): Promise<{ prizeWon: number; nextBalance: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('স্পিন পুরস্কার সংগ্রহ করতে আগে লগইন করুন!');
  }
  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) {
    throw new Error('অননুমোদিত অ্যাকাউন্ট অনুরোধ!');
  }

  const userRef = doc(db, 'users', safeUid);
  const txId = sanitizeId(
    'TX-SPIN-WIN-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900)
  );
  const txRef = doc(db, 'transactions', txId);
  const path = `users/${safeUid}`;

  try {
    return await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const data = userSnap.data();
      if (data.isBlocked) {
        throw new Error('USER_BLOCKED');
      }
      if (data.spinState !== 'pending' || typeof data.pendingSpinAt?.toMillis !== 'function') {
        throw new Error('কোনো পেন্ডিং স্পিন টিকিট পাওয়া যায়নি!');
      }

      const ms = data.pendingSpinAt.toMillis() as number;
      const { prizeWon } = deriveSpinResultFromTimestampMs(ms);
      const currBal = Number(data.balance || 0);
      if (!Number.isFinite(currBal) || currBal < 0) {
        throw new Error('INVALID_BALANCE');
      }
      const nextBalance = Number((currBal + prizeWon).toFixed(2));

      transaction.update(userRef, {
        spinState: 'idle',
        balance: nextBalance,
        lastSpinTxId: txId,
        updatedAt: serverTimestamp()
      });
      transaction.set(txRef, {
        id: txId,
        userId: safeUid,
        type: 'spin_game',
        title: truncateStr(`স্পিন & উইন পুরস্কার জয় (+৳${prizeWon})`, 240, 'স্পিন পুরস্কার'),
        amount: prizeWon,
        date: truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        ),
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      return { prizeWon, nextBalance };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminToggleFirestoreUserBlock(
  targetUser: UserAccount,
  shouldBlock: boolean,
  reason?: string
): Promise<void> {
  assertAuthorizedAdmin();
  const safeUid = sanitizeId(targetUser.id);
  const path = `users/${safeUid}`;
  const updates: Record<string, unknown> = {
    isBlocked: shouldBlock,
    blockReason: shouldBlock
      ? truncateStr(reason, 300, 'সন্দেহজনক কার্যকলাপ ও পলিসি লঙ্ঘন')
      : '',
    blockedAt: shouldBlock
      ? truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        )
      : '',
    updatedAt: serverTimestamp()
  };
  try {
    await updateDoc(doc(db, 'users', safeUid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// ORDERS, SMART ESCROW, WITHDRAWALS, JOBS, PROOFS, FEEDBACKS & TRANSACTIONS
// ============================================================================
export async function createFirestoreOrderAtomic(
  order: Order,
  resellerId: string
): Promise<{ verifiedCommission: number; verifiedSellingPrice: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('অর্ডার বুকিং করতে আগে লগইন করুন!');
  }
  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(resellerId) !== authUid) {
    throw new Error('অননুমোদিত রিসেলার অ্যাকাউন্ট!');
  }

  const orderId = sanitizeId(order.id);
  const productId = sanitizeId(order.productId);
  const qty = order.quantity !== undefined ? Math.floor(Number(order.quantity)) : 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw new Error('পণ্যের পরিমাণ ১ থেকে ৫০ এর মধ্যে হতে হবে!');
  }

  const compressedImg = await compressProductImage(order.productImage);
  const userRef = doc(db, 'users', authUid);
  const productRef = doc(db, 'products', productId);
  const orderRef = doc(db, 'orders', orderId);
  const path = `orders/${orderId}`;

  try {
    return await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      const productSnap = await transaction.get(productRef);

      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      if (userSnap.data().isBlocked) {
        throw new Error('আপনার অ্যাকাউন্ট স্থগিত থাকায় অর্ডার বুকিং করা যাবে না।');
      }
      if (!productSnap.exists() || productSnap.data().status !== 'published') {
        throw new Error('পণ্যটি বর্তমানে পাওয়া যাচ্ছে না।');
      }

      const prodData = productSnap.data();
      const basePrice = assertFinitePositive(prodData.customerPrice, 1, 10000000, 'পণ্যের মূল্য');
      const baseCommission = assertFinitePositive(
        Number(prodData.commission ?? 0),
        0,
        1000000,
        'পণ্য কমিশন'
      );

      const submittedTotalSelling = Number(order.sellingPrice);
      const unitSellingPrice = submittedTotalSelling / qty;
      if (
        !Number.isFinite(submittedTotalSelling) ||
        !Number.isFinite(unitSellingPrice) ||
        unitSellingPrice < basePrice - 0.01 ||
        submittedTotalSelling > 10000000
      ) {
        throw new Error(`বিক্রয়মূল্য নির্ধারিত মূল্যের (৳${basePrice}) কম হতে পারবে না!`);
      }

      const verifiedSellingPrice = Number((unitSellingPrice * qty).toFixed(2));
      const unitCommission = baseCommission + Math.max(0, unitSellingPrice - basePrice);
      const verifiedCommission = Number((unitCommission * qty).toFixed(2));

      transaction.set(orderRef, {
        id: orderId,
        userId: authUid,
        resellerUserId: authUid,
        ownerUserId: authUid,
        productId,
        productTitle: truncateStr(order.productTitle, 300, 'পণ্য'),
        productImage: compressedImg,
        quantity: qty,
        customerName: truncateStr(order.customerName, 100, 'কাস্টমার'),
        customerPhone: truncateStr(order.customerPhone, 20, '01700000000'),
        customerAddress: truncateStr(order.customerAddress, 400, 'ঢাকা'),
        cityType: order.cityType === 'outside_dhaka' ? 'outside_dhaka' : 'inside_dhaka',
        sellingPrice: verifiedSellingPrice,
        commission: verifiedCommission,
        status: 'pending_courier',
        escrowPlaced: false,
        escrowAmount: verifiedCommission,
        escrowReleased: false,
        escrowCancelled: false,
        archived: false,
        resellerName: truncateStr(
          (userSnap.data().name as string) || order.resellerName,
          100,
          'রিসেলার'
        ),
        date: truncateStr(order.date, 80, 'আজ'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      return { verifiedCommission, verifiedSellingPrice };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminShipOrderAtomic(
  orderId: string
): Promise<{ ownerUid: string; escrowAmt: number }> {
  assertAuthorizedAdmin();
  const id = sanitizeId(orderId);
  const path = `orders/${id}`;
  const orderRef = doc(db, 'orders', id);
  const txId = sanitizeId(
    'TX-ESC-' + id.slice(-8) + '-' + Date.now().toString(36).toUpperCase()
  );
  const txRef = doc(db, 'transactions', txId);

  try {
    return await runTransaction(db, async transaction => {
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি!');
      }
      const orderData = orderSnap.data();
      if (
        orderData.status !== 'pending_courier' ||
        orderData.escrowPlaced === true ||
        orderData.escrowReleased === true ||
        orderData.escrowCancelled === true
      ) {
        throw new Error('এই অর্ডারটি ইতিমধ্যে ডিসপ্যাচ বা প্রসেস করা হয়েছে!');
      }

      const rawOwner = String(
        orderData.resellerUserId || orderData.ownerUserId || orderData.userId || ''
      ).trim();
      if (!rawOwner) {
        throw new Error('অর্ডারের সাথে কোনো রিসেলার আইডি সংযুক্ত নেই!');
      }
      const ownerUid = sanitizeId(rawOwner);
      if (
        (orderData.userId && sanitizeId(String(orderData.userId)) !== ownerUid) ||
        (orderData.resellerUserId && sanitizeId(String(orderData.resellerUserId)) !== ownerUid) ||
        (orderData.ownerUserId && sanitizeId(String(orderData.ownerUserId)) !== ownerUid)
      ) {
        throw new Error('অর্ডার মালিকানার তথ্যে অসঙ্গতি পাওয়া গেছে!');
      }

      const userRef = doc(db, 'users', ownerUid);
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('অর্ডারের রিসেলার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি!');
      }

      const escrowAmt = assertFinitePositive(
        Number(orderData.escrowAmount ?? orderData.commission ?? 0),
        0,
        1000000,
        'এস্ক্রো কমিশন'
      );
      const currEscrow = Math.max(0, Number(userSnap.data().pendingEscrowBalance || 0));
      if (!Number.isFinite(currEscrow)) {
        throw new Error('INVALID_ESCROW_BALANCE');
      }
      const nextEscrow = Number((currEscrow + escrowAmt).toFixed(2));

      transaction.update(userRef, {
        pendingEscrowBalance: nextEscrow,
        updatedAt: serverTimestamp()
      });

      transaction.update(orderRef, {
        status: 'shipped',
        escrowPlaced: true,
        escrowAmount: escrowAmt,
        updatedAt: serverTimestamp()
      });

      transaction.set(txRef, {
        id: txId,
        userId: ownerUid,
        type: 'resell_commission',
        title: truncateStr(
          `অর্ডার #${id} কুরিয়ারে ডিসপ্যাচ: ৳${escrowAmt} এস্ক্রো সুরক্ষায়`,
          240,
          'রিসেলিং কমিশন'
        ),
        amount: escrowAmt,
        date: truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        ),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      return { ownerUid, escrowAmt };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminApproveEscrowOrderAtomic(
  orderId: string
): Promise<{ ownerUid: string; releaseAmt: number }> {
  const adminUser = assertAuthorizedAdmin();
  const id = sanitizeId(orderId);
  const path = `orders/${id}`;
  const orderRef = doc(db, 'orders', id);
  const txId = sanitizeId(
    'TX-REL-' + id.slice(-8) + '-' + Date.now().toString(36).toUpperCase()
  );
  const txRef = doc(db, 'transactions', txId);

  try {
    return await runTransaction(db, async transaction => {
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি!');
      }
      const orderData = orderSnap.data();
      if (
        orderData.status === 'delivered_paid' ||
        orderData.status === 'cancelled' ||
        orderData.escrowReleased === true ||
        orderData.escrowCancelled === true ||
        Boolean(orderData.payoutTransactionId)
      ) {
        throw new Error('এই অর্ডারের কমিশন ইতিমধ্যে রিলিজ বা বাতিল করা হয়েছে!');
      }

      const rawOwner = String(
        orderData.resellerUserId || orderData.ownerUserId || orderData.userId || ''
      ).trim();
      if (!rawOwner) {
        throw new Error('অর্ডারের সাথে কোনো রিসেলার আইডি সংযুক্ত নেই!');
      }
      const ownerUid = sanitizeId(rawOwner);
      if (
        (orderData.userId && sanitizeId(String(orderData.userId)) !== ownerUid) ||
        (orderData.resellerUserId && sanitizeId(String(orderData.resellerUserId)) !== ownerUid) ||
        (orderData.ownerUserId && sanitizeId(String(orderData.ownerUserId)) !== ownerUid)
      ) {
        throw new Error('অর্ডার মালিকানার তথ্যে অসঙ্গতি পাওয়া গেছে!');
      }

      const userRef = doc(db, 'users', ownerUid);
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('রিসেলার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি!');
      }

      const releaseAmt = assertFinitePositive(
        Number(orderData.escrowAmount ?? orderData.commission ?? 0),
        0,
        1000000,
        'রিলিজ কমিশন'
      );

      const userData = userSnap.data();
      const currBal = Math.max(0, Number(userData.balance || 0));
      const currEscrow = Math.max(0, Number(userData.pendingEscrowBalance || 0));
      if (!Number.isFinite(currBal) || !Number.isFinite(currEscrow)) {
        throw new Error('INVALID_USER_BALANCES');
      }

      const nextBal = Number((currBal + releaseAmt).toFixed(2));
      const nextEscrow =
        orderData.escrowPlaced === true
          ? Math.max(0, Number((currEscrow - releaseAmt).toFixed(2)))
          : currEscrow;

      const archivedAt = truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      );

      transaction.update(userRef, {
        balance: nextBal,
        pendingEscrowBalance: nextEscrow,
        updatedAt: serverTimestamp()
      });

      transaction.set(txRef, {
        id: txId,
        userId: ownerUid,
        type: 'resell_commission',
        title: truncateStr(
          `অর্ডার #${id} ডেলিভার্ড: ৳${releaseAmt} এস্ক্রো কমিশন রিলিজ`,
          240,
          'এস্ক্রো কমিশন রিলিজ'
        ),
        amount: releaseAmt,
        date: archivedAt,
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      transaction.update(orderRef, {
        status: 'delivered_paid',
        escrowPlaced: true,
        escrowAmount: releaseAmt,
        escrowReleased: true,
        escrowCancelled: false,
        archived: true,
        archivedAt,
        releasedBy: sanitizeId(adminUser.uid),
        payoutTransactionId: txId,
        updatedAt: serverTimestamp()
      });

      return { ownerUid, releaseAmt };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminCancelOrderAtomic(
  orderId: string
): Promise<{ ownerUid: string; voidedEscrowAmt: number }> {
  assertAuthorizedAdmin();
  const id = sanitizeId(orderId);
  const path = `orders/${id}`;
  const orderRef = doc(db, 'orders', id);

  try {
    return await runTransaction(db, async transaction => {
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি!');
      }
      const orderData = orderSnap.data();
      if (
        orderData.status === 'delivered_paid' ||
        orderData.status === 'cancelled' ||
        orderData.escrowReleased === true ||
        orderData.escrowCancelled === true
      ) {
        throw new Error('ডেলিভার্ড বা ইতিমধ্যে বাতিলকৃত অর্ডার পরিবর্তন করা যাবে না!');
      }

      const rawOwner = String(
        orderData.resellerUserId || orderData.ownerUserId || orderData.userId || ''
      ).trim();
      const ownerUid = rawOwner ? sanitizeId(rawOwner) : '';
      const escrowAmt = Math.max(0, Number(orderData.escrowAmount ?? orderData.commission ?? 0));
      let voidedEscrowAmt = 0;

      if (ownerUid && orderData.escrowPlaced === true && Number.isFinite(escrowAmt) && escrowAmt > 0) {
        const userRef = doc(db, 'users', ownerUid);
        const userSnap = await transaction.get(userRef);
        if (userSnap.exists()) {
          const currEscrow = Math.max(0, Number(userSnap.data().pendingEscrowBalance || 0));
          const nextEscrow = Math.max(0, Number((currEscrow - escrowAmt).toFixed(2)));
          transaction.update(userRef, {
            pendingEscrowBalance: nextEscrow,
            updatedAt: serverTimestamp()
          });
          voidedEscrowAmt = escrowAmt;
        }
      }

      const archivedAt = truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      );

      transaction.update(orderRef, {
        status: 'cancelled',
        escrowReleased: false,
        escrowCancelled: true,
        archived: true,
        archivedAt,
        updatedAt: serverTimestamp()
      });

      return { ownerUid, voidedEscrowAmt };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitAtomicWithdrawal(
  req: WithdrawalRequest,
  tx: Transaction
): Promise<{ feePercent: number; feeAmount: number; netAmount: number; trxId: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('টাকা উত্তোলন করতে আগে লগইন করুন!');
  }
  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(req.userId) !== authUid) {
    throw new Error('অননুমোদিত উইথড্রয়াল অনুরোধ!');
  }

  const numAmount = assertFinitePositive(req.amount, 100, 500000, 'উত্তোলনের পরিমাণ');
  const feePercent = 5;
  const feeAmount = Number(((numAmount * feePercent) / 100).toFixed(2));
  const netAmount = Number((numAmount - feeAmount).toFixed(2));

  const wId = sanitizeId(req.id);
  const txId = sanitizeId(tx.id);
  const normalizedTrxId = normalizeTransactionId(
    req.trxId || tx.trxId || `BK${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  );
  if (normalizedTrxId.length < 4) {
    throw new Error('বৈধ Transaction ID (TrxID) তৈরি হয়নি। আবার চেষ্টা করুন।');
  }

  const userRef = doc(db, 'users', authUid);
  const withdrawalRef = doc(db, 'withdrawals', wId);
  const txRef = doc(db, 'transactions', txId);
  const usedTrxRef = doc(db, 'usedTransactionIds', normalizedTrxId);
  const path = `withdrawals/${wId}`;

  try {
    await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      const existingWdrSnap = await transaction.get(withdrawalRef);
      const usedTrxSnap = await transaction.get(usedTrxRef);
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      if (existingWdrSnap.exists()) {
        throw new Error('এই উইথড্রয়াল রিকোয়েস্টটি ইতিমধ্যে জমা হয়েছে! ডাবল ক্লিক এড়িয়ে চলুন।');
      }
      if (usedTrxSnap.exists()) {
        throw new Error('এই Transaction ID (TrxID) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
      }

      const userData = userSnap.data();
      if (userData.isBlocked) {
        throw new Error('আপনার অ্যাকাউন্ট স্থগিত রয়েছে।');
      }

      const currBal = Number(userData.balance || 0);
      if (!Number.isFinite(currBal) || currBal < numAmount) {
        throw new Error('অপর্যাপ্ত ব্যালেন্স! উত্তোলন সম্ভব নয়।');
      }

      const nextBal = Number((currBal - numAmount).toFixed(2));
      transaction.update(userRef, {
        balance: nextBal,
        lastWithdrawalId: wId,
        updatedAt: serverTimestamp()
      });

      transaction.set(usedTrxRef, {
        id: normalizedTrxId,
        uid: authUid,
        source: 'withdrawal',
        refId: wId,
        createdAt: serverTimestamp()
      });

      const wPayload: Record<string, unknown> = {
        id: wId,
        userId: authUid,
        userName: truncateStr((userData.name as string) || req.userName, 100, 'Member'),
        userPhone: truncateStr(req.userPhone, 20, '01700000000'),
        method: req.method,
        accountType: req.accountType === 'agent' ? 'agent' : 'personal',
        accountNumber: truncateStr(req.accountNumber, 20, '01700000000'),
        amount: numAmount,
        feePercent,
        feeAmount,
        netAmount,
        trxId: normalizedTrxId,
        date: truncateStr(req.date, 80, 'আজ'),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const txPayload: Record<string, unknown> = {
        id: txId,
        userId: authUid,
        type: 'withdrawal',
        title: truncateStr(
          `${tx.title || 'ক্যাশ আউট রিকোয়েস্ট'} (৫% ফি: ৳${feeAmount.toFixed(2)}, নেট: ৳${netAmount.toFixed(2)})`,
          240,
          'ক্যাশ আউট রিকোয়েস্ট'
        ),
        amount: numAmount,
        date: truncateStr(tx.date, 80, 'আজ'),
        status: 'pending',
        refId: wId,
        trxId: normalizedTrxId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (tx.method) txPayload.method = truncateStr(tx.method, 32);
      if (tx.account) txPayload.account = truncateStr(tx.account, 32);

      transaction.set(withdrawalRef, wPayload);
      transaction.set(txRef, txPayload);
    });
    return { feePercent, feeAmount, netAmount, trxId: normalizedTrxId };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Transaction ID') ||
        error.message.includes('অপর্যাপ্ত ব্যালেন্স') ||
        error.message.includes('ইতিমধ্যে জমা হয়েছে') ||
        error.message.includes('স্থগিত রয়েছে') ||
        error.message === 'USER_NOT_FOUND')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminResolveWithdrawalAtomic(
  withdrawalId: string,
  status: 'approved' | 'rejected',
  extra?: { trxId?: string; rejectReason?: string }
): Promise<{ userId: string; amount: number; feeAmount: number; netAmount: number }> {
  assertAuthorizedAdmin();
  const id = sanitizeId(withdrawalId);
  const path = `withdrawals/${id}`;
  const withdrawalRef = doc(db, 'withdrawals', id);
  const refundTxId = sanitizeId(
    'TX-REF-' + id.slice(-8) + '-' + Date.now().toString(36).toUpperCase()
  );
  const refundTxRef = doc(db, 'transactions', refundTxId);

  const adminUid = sanitizeId(assertAuthorizedAdmin().uid);
  const customApproveTrxId = extra?.trxId ? normalizeTransactionId(extra.trxId) : '';
  const customTrxRef =
    status === 'approved' && customApproveTrxId.length >= 4
      ? doc(db, 'usedTransactionIds', customApproveTrxId)
      : null;

  try {
    return await runTransaction(db, async transaction => {
      const wdrSnap = await transaction.get(withdrawalRef);
      const customTrxSnap = customTrxRef ? await transaction.get(customTrxRef) : null;
      if (!wdrSnap.exists()) {
        throw new Error('উইথড্রয়াল রিকোয়েস্ট পাওয়া যায়নি!');
      }
      const wdrData = wdrSnap.data();
      if (wdrData.status !== 'pending') {
        throw new Error('এই উইথড্রয়াল রিকোয়েস্টটি ইতিমধ্যে প্রসেস করা হয়েছে!');
      }

      const existingTrxId = normalizeTransactionId(String(wdrData.trxId || ''));
      if (
        customTrxRef &&
        customApproveTrxId !== existingTrxId &&
        customTrxSnap &&
        customTrxSnap.exists()
      ) {
        throw new Error('এই Transaction ID (TrxID) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে নতুন ও সঠিক TrxID দিন।');
      }

      const targetUid = sanitizeId(String(wdrData.userId || ''));
      const amount = assertFinitePositive(wdrData.amount, 100, 500000, 'উইথড্রয়াল পরিমাণ');
      const feeAmount =
        typeof wdrData.feeAmount === 'number' && Number.isFinite(wdrData.feeAmount)
          ? Number(wdrData.feeAmount.toFixed(2))
          : Number(((amount * 5) / 100).toFixed(2));
      const netAmount =
        typeof wdrData.netAmount === 'number' && Number.isFinite(wdrData.netAmount)
          ? Number(wdrData.netAmount.toFixed(2))
          : Number((amount - feeAmount).toFixed(2));

      if (status === 'rejected') {
        const userRef = doc(db, 'users', targetUid);
        const userSnap = await transaction.get(userRef);
        if (userSnap.exists()) {
          const currBal = Math.max(0, Number(userSnap.data().balance || 0));
          const nextBal = Number((currBal + amount).toFixed(2));
          transaction.update(userRef, {
            balance: nextBal,
            updatedAt: serverTimestamp()
          });
        }

        const refundTxPayload: Record<string, unknown> = {
          id: refundTxId,
          userId: targetUid,
          type: 'withdrawal_refund',
          title: truncateStr(`বাতিলকৃত উইথড্র রিফান্ড: ৳${amount} ফেরত`, 240, 'উইথড্র রিফান্ড'),
          amount,
          date: truncateStr(
            'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
            80,
            'আজ'
          ),
          status: 'completed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };
        if (wdrData.method) refundTxPayload.method = truncateStr(String(wdrData.method), 32);
        transaction.set(refundTxRef, refundTxPayload);
      }

      if (customTrxRef && customApproveTrxId !== existingTrxId) {
        transaction.set(customTrxRef, {
          id: customApproveTrxId,
          uid: adminUid,
          source: 'withdrawal',
          refId: id,
          createdAt: serverTimestamp()
        });
      }

      const updates: Record<string, unknown> = {
        status,
        updatedAt: serverTimestamp()
      };
      if (customApproveTrxId) updates.trxId = customApproveTrxId;
      if (extra?.rejectReason) updates.rejectReason = truncateStr(extra.rejectReason, 300);

      transaction.update(withdrawalRef, updates);
      return { userId: targetUid, amount, feeAmount, netAmount };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Transaction ID') ||
        error.message.includes('ইতিমধ্যে') ||
        error.message.includes('পাওয়া যায়নি'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createFirestoreMicroJob(job: MicroJob, authorId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('মাইক্রো-জব পোস্ট করতে আগে লগইন করুন!');
  }
  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(authorId) !== authUid) {
    throw new Error('অননুমোদিত জব সাবমিশন!');
  }

  const isAdminActor = isAuthorizedAdminUser(fbUser);
  if (!isAdminActor) {
    const userSnap = await getDoc(doc(db, 'users', authUid));
    if (!userSnap.exists() || userSnap.data().isBlocked) {
      throw new Error('স্থগিত অ্যাকাউন্ট থেকে জব পোস্ট করা যাবে না।');
    }
  }

  const id = sanitizeId(job.id);
  const path = `jobs/${id}`;
  const rewardVal = assertFinitePositive(job.reward, 0.1, 100000, 'টাস্ক রিওয়ার্ড');
  const slotsVal = Math.floor(assertFinitePositive(job.totalSlots, 1, 1000000, 'মোট স্লট'));
  const safeInstructions = (job.instructions || [])
    .map(i => truncateStr(i, 300))
    .filter(Boolean)
    .slice(0, 10);

  const payload: Record<string, unknown> = {
    id,
    title: truncateStr(job.title, 240, 'মাইক্রো জব'),
    category: truncateStr(job.category, 64, 'Custom'),
    platform: truncateStr(job.platform, 64, 'Custom'),
    reward: Number(rewardVal.toFixed(2)),
    estimatedTime: truncateStr(job.estimatedTime, 64, '২ মিনিট'),
    completedSlots: 0,
    totalSlots: slotsVal,
    instructions: safeInstructions.length > 0 ? safeInstructions : ['নির্দেশনা অনুসরণ করুন'],
    proofPlaceholder: truncateStr(job.proofPlaceholder, 240, 'প্রুফ জমা দিন'),
    targetUrl: truncateStr(job.targetUrl, 500, 'https://youtube.com'),
    // User-submitted tasks MUST remain pending admin approval before going live
    status: isAdminActor && job.status === 'active' ? 'active' : 'pending_admin_approval',
    authorId: authUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const safeProofFields = Array.isArray(job.proofFields)
    ? Array.from(
        new Set(
          job.proofFields.filter((f): f is NonNullable<MicroJob['proofFields']>[number] =>
            f === 'screenshot' || f === 'username' || f === 'trxId' || f === 'comment'
          )
        )
      ).slice(0, 4)
    : [];
  const safeRequiredProofs = sanitizeRequiredProofs(job.requiredProofs);
  const safeCustomProofLabel = job.customProofLabel ? truncateStr(job.customProofLabel, 250) : '';

  if (job.titleEn) payload.titleEn = truncateStr(job.titleEn, 240);
  if (typeof job.isUserGenerated === 'boolean') payload.isUserGenerated = job.isUserGenerated;
  if (job.postedBy) payload.postedBy = truncateStr(job.postedBy, 100);
  if (job.senderPhone) payload.senderPhone = truncateStr(job.senderPhone, 20);
  if (job.paymentTrxId) payload.paymentTrxId = truncateStr(job.paymentTrxId, 64);
  if (typeof job.totalBudget === 'number' && Number.isFinite(job.totalBudget)) {
    payload.totalBudget = Math.max(0, Number(job.totalBudget.toFixed(2)));
  }
  if (safeProofFields.length > 0) payload.proofFields = safeProofFields;
  if (safeRequiredProofs.length > 0) payload.requiredProofs = safeRequiredProofs;
  if (safeCustomProofLabel) payload.customProofLabel = safeCustomProofLabel;

  try {
    await setDoc(doc(db, 'jobs', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdateFirestoreJobStatus(
  jobId: string,
  status: MicroJob['status'],
  customOptions?: { reward?: number; totalBudget?: number }
): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(jobId);
  const path = `jobs/${id}`;
  const updatePayload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp()
  };

  if (typeof customOptions?.reward === 'number' && Number.isFinite(customOptions.reward)) {
    const safeReward = assertFinitePositive(customOptions.reward, 0.1, 100000, 'টাস্ক রিওয়ার্ড');
    updatePayload.reward = Number(safeReward.toFixed(2));
  }
  if (typeof customOptions?.totalBudget === 'number' && Number.isFinite(customOptions.totalBudget)) {
    updatePayload.totalBudget = Math.max(0, Number(customOptions.totalBudget.toFixed(2)));
  }

  try {
    await updateDoc(doc(db, 'jobs', id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteFirestoreJob(jobId: string): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(jobId);
  const path = `jobs/${id}`;
  try {
    await deleteDoc(doc(db, 'jobs', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminDeleteAllFirestoreJobs(): Promise<number> {
  assertAuthorizedAdmin();
  const path = 'jobs';
  try {
    const snap = await getDocs(collection(db, 'jobs'));
    if (snap.empty) return 0;

    let deleted = 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = docs.slice(i, i + 400);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted++;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFirestoreTaskProof(
  proof: TaskProofSubmission,
  submitterUserId: string
): Promise<{ proofId: string; verifiedReward: number; verifiedJobTitle: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('কাজের প্রমাণ জমা দিতে আগে লগইন করুন!');
  }
  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(submitterUserId) !== authUid) {
    throw new Error('অননুমোদিত প্রুফ সাবমিশন!');
  }

  const jobId = sanitizeId(proof.jobId);
  // Deterministic proof document ID guarantees at most ONE submission per (jobId, userId)
  const deterministicId = sanitizeId(buildDeterministicProofId(jobId, authUid));
  const path = `proofs/${deterministicId}`;
  const userRef = doc(db, 'users', authUid);
  const jobRef = doc(db, 'jobs', jobId);
  const proofRef = doc(db, 'proofs', deterministicId);
  const jobClaimRef = doc(db, 'users', authUid, 'jobClaims', jobId);

  const safeEntries = Array.isArray(proof.proofEntries)
    ? proof.proofEntries
        .filter(e => e && typeof e.label === 'string' && typeof e.value === 'string' && e.value.trim().length > 0)
        .slice(0, 8)
        .map(e => ({
          label: truncateStr(e.label, 200, 'প্রমাণ'),
          type: (e.type === 'image' ? 'image' : e.type === 'trxId' ? 'trxId' : 'text') as
            | 'image'
            | 'text'
            | 'trxId',
          value: truncateStr(
            e.type === 'trxId' ? normalizeTransactionId(e.value) : e.value,
            600,
            'Submitted'
          )
        }))
    : [];

  const safeImages = Array.isArray(proof.proofImages)
    ? proof.proofImages
        .filter(
          img =>
            img &&
            typeof img.dataUrl === 'string' &&
            img.dataUrl.length >= 10 &&
            img.dataUrl.length <= 220000 &&
            (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(img.dataUrl) ||
              /^https?:\/\//i.test(img.dataUrl))
        )
        .slice(0, 4)
        .map(img => ({
          label: truncateStr(img.label, 200, 'স্ক্রিনশট'),
          dataUrl: img.dataUrl
        }))
    : [];

  const extractedTrxIds = extractProofTrxIds(proof.proofText || '', safeEntries);
  const usedTrxRefs = extractedTrxIds.map(trx => ({
    trx,
    ref: doc(db, 'usedTransactionIds', trx)
  }));

  try {
    return await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      const jobSnap = await transaction.get(jobRef);
      const existingProofSnap = await transaction.get(proofRef);
      const jobClaimSnap = await transaction.get(jobClaimRef);
      const usedTrxSnaps = await Promise.all(usedTrxRefs.map(item => transaction.get(item.ref)));

      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      if (userSnap.data().isBlocked) {
        throw new Error('আপনার অ্যাকাউন্ট স্থগিত থাকায় প্রুফ জমা দেওয়া যাবে না।');
      }
      if (!jobSnap.exists() || jobSnap.data().status !== 'active') {
        throw new Error('এই মাইক্রো-টাস্কটি বর্তমানে সক্রিয় নেই।');
      }
      if (existingProofSnap.exists() || jobClaimSnap.exists()) {
        throw new Error(
          'আপনি ইতিমধ্যে এই মাইক্রো-জবে প্রুফ জমা দিয়েছেন! একই অ্যাকাউন্ট থেকে দ্বিতীয়বার জমা দেওয়া যাবে না।'
        );
      }
      for (let i = 0; i < usedTrxSnaps.length; i++) {
        if (usedTrxSnaps[i].exists()) {
          throw new Error(
            `এই Transaction ID (${usedTrxRefs[i].trx}) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে নতুন ও সঠিক TrxID দিন।`
          );
        }
      }

      const jobData = jobSnap.data();
      const completedSlots = Math.floor(Number(jobData.completedSlots || 0));
      const totalSlots = Math.floor(Number(jobData.totalSlots || 0));
      if (completedSlots >= totalSlots) {
        throw new Error('এই টাস্কটির সকল স্লট ইতিমধ্যে পূর্ণ হয়ে গেছে!');
      }

      const verifiedReward = assertFinitePositive(jobData.reward, 0.1, 100000, 'টাস্ক রিওয়ার্ড');
      const verifiedJobTitle = truncateStr(
        String(jobData.title || proof.jobTitle || 'টাস্ক'),
        240,
        'টাস্ক'
      );

      for (const item of usedTrxRefs) {
        transaction.set(item.ref, {
          id: item.trx,
          uid: authUid,
          source: 'task_proof',
          refId: deterministicId,
          createdAt: serverTimestamp()
        });
      }

      transaction.set(jobClaimRef, {
        jobId,
        userId: authUid,
        proofId: deterministicId,
        createdAt: serverTimestamp()
      });

      const proofDocPayload: Record<string, unknown> = {
        id: deterministicId,
        jobId,
        jobTitle: verifiedJobTitle,
        workerId: authUid,
        submitterUserId: authUid,
        workerName: truncateStr((userSnap.data().name as string) || proof.workerName, 100, 'Worker'),
        workerPhone: truncateStr(proof.workerPhone, 20, 'N/A'),
        reward: Number(verifiedReward.toFixed(2)),
        proofText: truncateStr(proof.proofText, 1000, 'Submitted'),
        submittedAt: truncateStr(proof.submittedAt, 80, 'এইমাত্র'),
        status: 'pending',
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (safeEntries.length > 0) proofDocPayload.proofEntries = safeEntries;
      if (safeImages.length > 0) proofDocPayload.proofImages = safeImages;

      transaction.set(proofRef, proofDocPayload);

      return { proofId: deterministicId, verifiedReward, verifiedJobTitle };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Transaction ID') ||
        error.message.includes('TrxID') ||
        error.message.includes('দ্বিতীয়বার') ||
        error.message.includes('ইতিমধ্যে') ||
        error.message.includes('সক্রিয় নেই') ||
        error.message.includes('সকল স্লট') ||
        error.message.includes('স্থগিত থাকায়') ||
        error.message === 'USER_NOT_FOUND')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminApproveTaskProofAtomic(
  proofId: string
): Promise<{ submitterUid: string; verifiedReward: number; jobTitle: string }> {
  const adminUser = assertAuthorizedAdmin();
  const id = sanitizeId(proofId);
  const path = `proofs/${id}`;
  const proofRef = doc(db, 'proofs', id);
  const txId = sanitizeId(
    'TX-PRF-' + id.slice(-8) + '-' + Date.now().toString(36).toUpperCase()
  );
  const txRef = doc(db, 'transactions', txId);

  try {
    return await runTransaction(db, async transaction => {
      const proofSnap = await transaction.get(proofRef);
      if (!proofSnap.exists()) {
        throw new Error('টাস্ক প্রুফ সাবমিশনটি পাওয়া যায়নি!');
      }

      const proofData = proofSnap.data();
      if (proofData.status !== 'pending' || Boolean(proofData.payoutTransactionId)) {
        throw new Error('এই টাস্ক প্রুফটি ইতিমধ্যে অনুমোদিত বা প্রক্রিয়াকরণ করা হয়েছে!');
      }

      const rawSubmitter = String(
        proofData.submitterUserId || proofData.workerId || ''
      ).trim();
      if (!rawSubmitter) {
        throw new Error('সাবমিশনে সঠিক ইউজার আইডি পাওয়া যায়নি! পেআউট বাতিল করা হলো।');
      }
      const submitterUid = sanitizeId(rawSubmitter);
      if (
        proofData.submitterUserId &&
        proofData.workerId &&
        sanitizeId(String(proofData.submitterUserId)) !== sanitizeId(String(proofData.workerId))
      ) {
        throw new Error('সাবমিটার ইউজার আইডিতে অসঙ্গতি পাওয়া গেছে!');
      }

      const jobId = sanitizeId(String(proofData.jobId || ''));
      const jobRef = doc(db, 'jobs', jobId);
      const userRef = doc(db, 'users', submitterUid);

      const userSnap = await transaction.get(userRef);
      const jobSnap = await transaction.get(jobRef);

      if (!userSnap.exists()) {
        throw new Error('সাবমিটকারী ইউজার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি!');
      }

      const storedProofReward = assertFinitePositive(proofData.reward, 0.1, 100000, 'প্রুফ রিওয়ার্ড');
      const verifiedReward = jobSnap.exists()
        ? assertFinitePositive(jobSnap.data().reward, 0.1, 100000, 'টাস্ক রিওয়ার্ড')
        : storedProofReward;

      if (Math.abs(verifiedReward - storedProofReward) > 0.01) {
        // Always pay the exact reward attached to the task/submission and never exceeding task reward
        throw new Error('টাস্ক রিওয়ার্ডের তথ্যে অসঙ্গতি থাকায় অনুমোদন স্থগিত করা হলো!');
      }

      const currBal = Math.max(0, Number(userSnap.data().balance || 0));
      if (!Number.isFinite(currBal)) {
        throw new Error('INVALID_USER_BALANCE');
      }
      const nextBal = Number((currBal + verifiedReward).toFixed(2));

      const archivedAt = truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      );
      const jobTitle = truncateStr(
        String(jobSnap.exists() ? jobSnap.data().title : proofData.jobTitle || 'মাইক্রো-টাস্ক'),
        240,
        'মাইক্রো-টাস্ক'
      );

      // 1. Verify parent job still has remaining slots (strictly enforce totalSlots cap)
      if (jobSnap.exists()) {
        const cSlots = Math.floor(Number(jobSnap.data().completedSlots || 0));
        const tSlots = Math.max(1, Math.floor(Number(jobSnap.data().totalSlots || 1)));
        if (cSlots >= tSlots) {
          throw new Error('এই টাস্কের সকল স্লট (মোট স্লট) ইতিমধ্যে পূর্ণ হয়ে লক রয়েছে! আর অনুমোদন সম্ভব নয়।');
        }
        transaction.update(jobRef, {
          completedSlots: cSlots + 1,
          updatedAt: serverTimestamp()
        });
      }

      // 2. Credit exact task reward ONLY to submission.submitterUserId
      transaction.update(userRef, {
        balance: nextBal,
        updatedAt: serverTimestamp()
      });

      // 3. Record ledger transaction for submitterUserId
      transaction.set(txRef, {
        id: txId,
        userId: submitterUid,
        type: 'micro_job',
        title: truncateStr(`প্রুফ অনুমোদিত: ${jobTitle}`, 240, 'প্রুফ অনুমোদিত'),
        amount: verifiedReward,
        date: archivedAt,
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      // 4. Mark proof approved & move to Approved/Archived proofs section atomically
      transaction.update(proofRef, {
        status: 'approved',
        archived: true,
        archivedAt,
        approvedBy: sanitizeId(adminUser.uid),
        payoutTransactionId: txId,
        updatedAt: serverTimestamp()
      });

      return { submitterUid, verifiedReward, jobTitle };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRejectTaskProofAtomic(proofId: string): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(proofId);
  const path = `proofs/${id}`;
  const proofRef = doc(db, 'proofs', id);

  try {
    await runTransaction(db, async transaction => {
      const proofSnap = await transaction.get(proofRef);
      if (!proofSnap.exists()) {
        throw new Error('টাস্ক প্রুফ সাবমিশনটি পাওয়া যায়নি!');
      }
      const proofData = proofSnap.data();
      if (proofData.status !== 'pending') {
        throw new Error('ইতিমধ্যে রিভিউকৃত সাবমিশন পরিবর্তন করা যাবে না!');
      }
      const archivedAt = truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      );
      transaction.update(proofRef, {
        status: 'rejected',
        archived: true,
        archivedAt,
        updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminArchiveFirestoreProof(
  proofId: string,
  archived = true
): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(proofId);
  const path = `proofs/${id}`;
  const archivedAt = archived
    ? truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      )
    : '';
  try {
    await updateDoc(doc(db, 'proofs', id), {
      archived,
      archivedAt,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createFirestoreFeedback(
  fb: FeedbackItem,
  userId: string
): Promise<void> {
  const id = sanitizeId(fb.id);
  const path = `feedbacks/${id}`;
  const payload: Record<string, unknown> = {
    id,
    userId: sanitizeId(userId),
    userName: truncateStr(fb.userName, 100, 'ইউজার'),
    userPhone: truncateStr(fb.userPhone || 'N/A', 100, 'N/A'),
    category: fb.category,
    subject: truncateStr(fb.subject, 200, 'সাপোর্ট বার্তা'),
    message: truncateStr(fb.message, 2000, 'বার্তা'),
    date: truncateStr(fb.date, 80, 'আজ'),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  if (fb.appealUserId) payload.appealUserId = sanitizeId(fb.appealUserId);

  try {
    await setDoc(doc(db, 'feedbacks', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminReplyFirestoreFeedback(
  feedbackId: string,
  reply: string
): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(feedbackId);
  const path = `feedbacks/${id}`;
  try {
    await updateDoc(doc(db, 'feedbacks', id), {
      adminReply: truncateStr(reply, 2000, 'সমাধান করা হয়েছে'),
      status: 'resolved',
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createFirestoreUserJobWithTx(
  job: MicroJob,
  tx: Transaction,
  authorId: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('মাইক্রো-জব পোস্ট করতে আগে লগইন করুন!');
  }
  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(authorId) !== authUid) {
    throw new Error('অননুমোদিত জব সাবমিশন!');
  }

  const jobId = sanitizeId(job.id);
  const txId = sanitizeId(tx.id);
  const normalizedTrxId = normalizeTransactionId(job.paymentTrxId || tx.trxId || '');
  if (!normalizedTrxId || normalizedTrxId.length < 4) {
    throw new Error('অনুগ্রহ করে সঠিক bKash Transaction ID (TrxID) লিখুন।');
  }

  const userRef = doc(db, 'users', authUid);
  const jobRef = doc(db, 'jobs', jobId);
  const txRef = doc(db, 'transactions', txId);
  const usedTrxRef = doc(db, 'usedTransactionIds', normalizedTrxId);

  const rewardVal = assertFinitePositive(job.reward, 0.1, 100000, 'টাস্ক রিওয়ার্ড');
  const slotsVal = Math.floor(assertFinitePositive(job.totalSlots, 1, 1000000, 'মোট স্লট'));
  const safeInstructions = (job.instructions || [])
    .map(i => truncateStr(i, 300))
    .filter(Boolean)
    .slice(0, 10);

  const jobPayload: Record<string, unknown> = {
    id: jobId,
    title: truncateStr(job.title, 240, 'মাইক্রো জব'),
    category: truncateStr(job.category, 64, 'Custom'),
    platform: truncateStr(job.platform, 64, 'Custom'),
    reward: Number(rewardVal.toFixed(2)),
    estimatedTime: truncateStr(job.estimatedTime, 64, '২ মিনিট'),
    completedSlots: 0,
    totalSlots: slotsVal,
    instructions: safeInstructions.length > 0 ? safeInstructions : ['নির্দেশনা অনুসরণ করুন'],
    proofPlaceholder: truncateStr(job.proofPlaceholder, 240, 'প্রুফ জমা দিন'),
    targetUrl: truncateStr(job.targetUrl, 500, 'https://youtube.com'),
    status: 'pending_admin_approval',
    authorId: authUid,
    paymentTrxId: normalizedTrxId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const safeProofFields = Array.isArray(job.proofFields)
    ? Array.from(
        new Set(
          job.proofFields.filter((f): f is NonNullable<MicroJob['proofFields']>[number] =>
            f === 'screenshot' || f === 'username' || f === 'trxId' || f === 'comment'
          )
        )
      ).slice(0, 4)
    : [];
  const safeRequiredProofs = sanitizeRequiredProofs(job.requiredProofs);
  const safeCustomProofLabel = job.customProofLabel ? truncateStr(job.customProofLabel, 250) : '';

  if (job.titleEn) jobPayload.titleEn = truncateStr(job.titleEn, 240);
  if (typeof job.isUserGenerated === 'boolean') jobPayload.isUserGenerated = job.isUserGenerated;
  if (job.postedBy) jobPayload.postedBy = truncateStr(job.postedBy, 100);
  if (job.senderPhone) jobPayload.senderPhone = truncateStr(job.senderPhone, 20);
  if (typeof job.totalBudget === 'number' && Number.isFinite(job.totalBudget)) {
    jobPayload.totalBudget = Math.max(0, Number(job.totalBudget.toFixed(2)));
  }
  if (safeProofFields.length > 0) jobPayload.proofFields = safeProofFields;
  if (safeRequiredProofs.length > 0) jobPayload.requiredProofs = safeRequiredProofs;
  if (safeCustomProofLabel) jobPayload.customProofLabel = safeCustomProofLabel;

  const txPayload: Record<string, unknown> = {
    id: txId,
    userId: authUid,
    type: 'job_posting',
    title: truncateStr(tx.title, 240, 'কাজ পোস্ট ফি'),
    amount: Math.max(0, Number(tx.amount)),
    date: truncateStr(tx.date, 80, 'আজ'),
    status: 'pending',
    refId: jobId,
    trxId: normalizedTrxId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  if (tx.method) txPayload.method = truncateStr(tx.method, 32);
  if (tx.account) txPayload.account = truncateStr(tx.account, 32);

  try {
    await runTransaction(db, async transaction => {
      const userSnap = await transaction.get(userRef);
      const jobSnap = await transaction.get(jobRef);
      const usedTrxSnap = await transaction.get(usedTrxRef);
      if (!userSnap.exists() || userSnap.data().isBlocked) {
        throw new Error('স্থগিত অ্যাকাউন্ট থেকে জব পোস্ট করা যাবে না।');
      }
      if (jobSnap.exists()) {
        throw new Error('এই জবটি ইতিমধ্যে সাবমিট করা হয়েছে!');
      }
      if (usedTrxSnap.exists()) {
        throw new Error('এই Transaction ID (TrxID) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে নতুন ও সঠিক TrxID দিন।');
      }
      transaction.set(usedTrxRef, {
        id: normalizedTrxId,
        uid: authUid,
        source: 'job_posting',
        refId: jobId,
        createdAt: serverTimestamp()
      });
      transaction.set(jobRef, jobPayload);
      transaction.set(txRef, txPayload);
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Transaction ID') ||
        error.message.includes('ইতিমধ্যে') ||
        error.message.includes('স্থগিত অ্যাকাউন্ট'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `jobs/${jobId}`);
  }
}

const TRANSACTION_HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Safely deletes ONLY expired transaction history log documents older than 30 days
 * for the authenticated user. Strictly NEVER alters user balance, coins, escrow,
 * withdrawals, orders, or gift code claim locks.
 */
export async function cleanupExpiredUserTransactions(uid: string): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser) return 0;

  const isGoogleUser = Boolean(fbUser.providerData?.some(p => p.providerId === 'google.com'));
  if (!fbUser.emailVerified && !isGoogleUser) return 0;

  const safeUid = sanitizeId(fbUser.uid);
  if (sanitizeId(uid) !== safeUid) return 0;

  // Give 60 seconds clock-skew margin past 30 days so Firestore request.time rule matches cleanly
  const cutoffMs = Date.now() - (TRANSACTION_HISTORY_RETENTION_MS + 60_000);
  try {
    const snap = await getDocs(
      query(collection(db, 'transactions'), where('userId', '==', safeUid))
    );
    const expiredRefs = snap.docs
      .filter(d => {
        const data = d.data();
        const ts = data.createdAt as { toMillis?: () => number } | undefined;
        const ms = typeof ts?.toMillis === 'function' ? ts.toMillis() : 0;
        return ms > 0 && ms < cutoffMs;
      })
      .map(d => d.ref);

    if (expiredRefs.length === 0) return 0;

    let deletedCount = 0;
    for (let i = 0; i < expiredRefs.length; i += 450) {
      const batch = writeBatch(db);
      const chunk = expiredRefs.slice(i, i + 450);
      chunk.forEach(ref => batch.delete(ref));
      await batch.commit();
      deletedCount += chunk.length;
    }
    return deletedCount;
  } catch {
    return 0;
  }
}

export async function getAdminPinFromFirestore(): Promise<string> {
  if (!isAuthorizedAdminUser()) {
    return '2026';
  }
  const ref = doc(db, 'settings', 'adminConfig');
  try {
    const serverSnap = await getDocFromServer(ref);
    if (serverSnap.exists() && typeof serverSnap.data().adminPin === 'string') {
      const val = (serverSnap.data().adminPin as string).trim();
      if (val) return val;
    }
    return '2026';
  } catch {
    try {
      const cacheSnap = await getDoc(ref);
      if (cacheSnap.exists() && typeof cacheSnap.data().adminPin === 'string') {
        const val = (cacheSnap.data().adminPin as string).trim();
        if (val) return val;
      }
    } catch {
      // Ignore cache error
    }
    return '2026';
  }
}

export async function saveAdminPinToFirestore(newPin: string): Promise<void> {
  const adminUser = assertAuthorizedAdmin();
  const currentUid = adminUser.uid;
  const path = 'settings/adminConfig';
  try {
    await setDoc(doc(db, 'settings', 'adminConfig'), {
      id: 'adminConfig',
      adminPin: truncateStr(newPin, 16, '2026'),
      updatedBy: currentUid,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Safely delete / clear all previously registered user accounts and their associated profile data
 * from Firebase Firestore (users/{uid} and users/{uid}/private/pii).
 * Strictly protects the super-admin account (mdmehadih181@gmail.com / role === 'admin')
 * and never touches system collections or settings.
 */
export async function cleanupOldUserAccounts(): Promise<{ deletedCount: number; preservedCount: number }> {
  assertAuthorizedAdmin();
  try {
    const usersCol = collection(db, 'users');
    const snap = await getDocs(usersCol);
    let deletedCount = 0;
    let preservedCount = 0;

    for (const userDoc of snap.docs) {
      const data = userDoc.data();
      const uid = userDoc.id;
      const isAdmin =
        (data.email && String(data.email).toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) ||
        (auth.currentUser && auth.currentUser.uid === uid);

      if (isAdmin) {
        preservedCount++;
        continue;
      }

      // 1. Delete isolated private PII subcollection document
      try {
        const piiRef = doc(db, 'users', uid, 'private', 'pii');
        await deleteDoc(piiRef).catch(() => {});
      } catch {}

      // 2. Delete the root user profile document
      await deleteDoc(doc(db, 'users', uid));
      deletedCount++;
    }

    return { deletedCount, preservedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'users');
    throw err;
  }
}

/**
 * Permanently deletes the current logged-in user's account from Firebase Auth and Firestore.
 * If user signed in with email/password, re-authenticates with provided password before deleting.
 */
export async function deleteCurrentUserAccount(password?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('কোনো সক্রিয় অ্যাকাউন্ট পাওয়া যায়নি।');
  }

  const uid = user.uid;

  // Protect master admin from self-deletion
  if (user.email && user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('মাস্টার অ্যাডমিন অ্যাকাউন্ট স্থায়ীভাবে সংরক্ষিত, এটি ডিলিট করা সম্ভব নয়।');
  }

  const trimmedPassword = (password || '').trim();
  if (!trimmedPassword) {
    throw new Error('অ্যাকাউন্ট ডিলিট করতে অনুগ্রহ করে আপনার পাসওয়ার্ড দিন!');
  }

  // Strictly verify password (or re-authenticate Google account) before deleting any data
  const hasPasswordProvider = user.providerData?.some(p => p.providerId === 'password');
  if (hasPasswordProvider && user.email) {
    try {
      const credential = EmailAuthProvider.credential(user.email, trimmedPassword);
      await reauthenticateWithCredential(user, credential);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/invalid-login-credentials'
      ) {
        throw new Error('ভুল পাসওয়ার্ড দিয়েছেন! আপনার অ্যাকাউন্টের সঠিক পাসওয়ার্ড দিন।');
      }
      throw new Error(formatFirebaseAuthErrorMessage(err, true));
    }
  } else if (user.providerData?.some(p => p.providerId === 'google.com')) {
    try {
      await reauthenticateWithPopup(user, googleProvider);
    } catch (err: unknown) {
      throw new Error(formatFirebaseAuthErrorMessage(err, true));
    }
  }

  try {
    await user.getIdToken(true);
  } catch {
    // Proceed with current token
  }

  // Read existing user profile & PII before removing so registry & referralCode records are cleaned up
  let userRefCode = uid.slice(0, 8).toUpperCase();
  let storedEmail = user.email || '';
  let storedPhone = '';

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists() && typeof userSnap.data().referralCode === 'string') {
      userRefCode = (userSnap.data().referralCode as string) || userRefCode;
    }
  } catch {
    // Non-fatal
  }

  const piiRef = doc(db, 'users', uid, 'private', 'pii');
  try {
    const piiSnap = await getDoc(piiRef);
    if (piiSnap.exists()) {
      storedEmail = (piiSnap.data().email as string) || storedEmail;
      storedPhone = (piiSnap.data().phone as string) || '';
    }
  } catch {
    // Non-fatal
  }

  // 1. Delete uniqueness registry entries so freed email & phone can be reused cleanly
  const normEmail = normalizeUniqueEmail(storedEmail);
  if (normEmail) {
    try {
      const emailKey = await hashUniqueIdentifier('email', normEmail);
      await deleteDoc(doc(db, 'emailRegistry', emailKey)).catch(() => {});
    } catch {
      // Ignore
    }
  }
  const normPhone = normalizeUniquePhone(storedPhone);
  if (normPhone && normPhone.length >= 6) {
    try {
      const phoneKey = await hashUniqueIdentifier('phone', normPhone);
      await deleteDoc(doc(db, 'phoneRegistry', phoneKey)).catch(() => {});
    } catch {
      // Ignore
    }
  }

  // 2. Delete referral code lookup documents
  await deleteDoc(doc(db, 'referralCodes', uid)).catch(() => {});
  if (userRefCode && userRefCode !== uid) {
    await deleteDoc(doc(db, 'referralCodes', userRefCode)).catch(() => {});
  }

  // 3. Delete private PII subcollection
  await deleteDoc(piiRef).catch(() => {});

  // 4. Delete main user profile in Firestore (must succeed so Admin Live Users removes immediately)
  await deleteDoc(doc(db, 'users', uid));

  // 5. Delete from Firebase Authentication & clear session
  try {
    await deleteUser(user);
  } finally {
    clearPendingSignupProfile();
    clearPendingReferralCode();
    await signOut(auth).catch(() => {});
  }
}

// ============================================================================
// DYNAMIC PROMOTIONAL GIFT CODES (ADMIN-MANAGED & USER REDEMPTION)
// ============================================================================
export async function createFirestoreGiftCode(gift: {
  code: string;
  type: 'coins' | 'balance';
  amount: number;
  description: string;
  maxUses?: number;
  expiresAt?: string;
}): Promise<void> {
  assertAuthorizedAdmin();
  const cleanCode = gift.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (!cleanCode || cleanCode.length < 2) {
    throw new Error('গিফট কোড কমপক্ষে ২ অক্ষরের হতে হবে (যেমন: BONUS100)');
  }
  const rawAmount = Math.min(100000, Math.max(1, Number(gift.amount)));
  const safeAmount = gift.type === 'coins' ? Math.floor(rawAmount) : Number(rawAmount.toFixed(2));
  if (!Number.isFinite(safeAmount) || safeAmount < 1) {
    throw new Error('রিওয়ার্ড অ্যামাউন্ট কমপক্ষে ১ হতে হবে!');
  }

  const path = `gift_codes/${cleanCode}`;
  const payload: Record<string, unknown> = {
    id: cleanCode,
    code: cleanCode,
    type: gift.type,
    amount: safeAmount,
    description: truncateStr(gift.description, 240, 'প্রমোশনাল গিফট রিওয়ার্ড'),
    timesUsed: 0,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (gift.maxUses !== undefined) {
    const parsedMax = Math.floor(Number(gift.maxUses));
    if (!Number.isFinite(parsedMax) || parsedMax < 1) {
      throw new Error('সর্বোচ্চ ব্যবহারের সীমা কমপক্ষে ১ হতে হবে!');
    }
    payload.maxUses = parsedMax;
  }

  if (gift.expiresAt && gift.expiresAt.trim()) {
    const expDate = new Date(gift.expiresAt.trim());
    if (Number.isNaN(expDate.getTime()) || expDate.getTime() <= Date.now()) {
      throw new Error('মেয়াদ শেষ হওয়ার তারিখ অবশ্যই ভবিষ্যতের সঠিক সময় হতে হবে!');
    }
    payload.expiresAt = Timestamp.fromDate(expDate);
  }

  try {
    await setDoc(doc(db, 'gift_codes', cleanCode), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFirestoreGiftCode(codeId: string): Promise<void> {
  assertAuthorizedAdmin();
  const safeId = sanitizeId(codeId.toUpperCase());
  const path = `gift_codes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'gift_codes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleFirestoreGiftCode(codeId: string, active: boolean): Promise<void> {
  assertAuthorizedAdmin();
  const safeId = sanitizeId(codeId.toUpperCase());
  const path = `gift_codes/${safeId}`;
  try {
    await updateDoc(doc(db, 'gift_codes', safeId), {
      active,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function redeemFirestoreGiftCode(
  rawCode: string,
  userId: string
): Promise<{ success: boolean; message: string; type?: 'coins' | 'balance'; amount?: number; description?: string }> {
  const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (!cleanCode || cleanCode.length < 2) {
    return { success: false, message: 'অনুগ্রহ করে একটি সঠিক গিফট কোড লিখুন!' };
  }

  const fbUser = auth.currentUser;
  if (!fbUser) {
    return { success: false, message: 'গিফট কোড রিডিম করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!' };
  }

  const isGoogleUser = Boolean(fbUser.providerData?.some(p => p.providerId === 'google.com'));
  if (!fbUser.emailVerified && !isGoogleUser) {
    return { success: false, message: 'গিফট কোড রিডিম করতে আপনার অ্যাকাউন্ট ইমেইল ভেরিফাই করুন!' };
  }

  const authUid = sanitizeId(fbUser.uid);
  if (sanitizeId(userId) !== authUid) {
    return { success: false, message: 'অননুমোদিত অনুরোধ! আপনার নিজস্ব অ্যাকাউন্ট দিয়ে চেষ্টা করুন।' };
  }

  // Legacy cross-device check against user's existing Firestore transactions (backward compatibility)
  const expectedTitle = `গিফট কোড রিওয়ার্ড (${cleanCode})`;
  try {
    const txSnap = await getDocs(
      query(collection(db, 'transactions'), where('userId', '==', authUid))
    );
    const alreadyClaimedInCloud = txSnap.docs.some(d => {
      const txData = d.data();
      return txData.type === 'gift_code' && txData.title === expectedTitle;
    });
    if (alreadyClaimedInCloud) {
      return { success: false, message: 'আপনি ইতিমধ্যে এই গিফট কোডটি ব্যবহার করেছেন!' };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'transactions');
  }

  const giftRef = doc(db, 'gift_codes', cleanCode);
  const claimRef = doc(db, 'gift_codes', cleanCode, 'claims', authUid);
  const userRef = doc(db, 'users', authUid);
  const txId = sanitizeId('TX-GIFT-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900));
  const txRef = doc(db, 'transactions', txId);

  try {
    const result = await runTransaction(db, async transaction => {
      const giftSnap = await transaction.get(giftRef);
      const claimSnap = await transaction.get(claimRef);
      const userSnap = await transaction.get(userRef);

      if (!giftSnap.exists()) {
        throw new Error('GIFT_NOT_FOUND');
      }

      const data = giftSnap.data();
      const timesUsed = Math.max(0, Math.floor(Number(data.timesUsed || 0)));
      const hasMaxUses = data.maxUses !== undefined && data.maxUses !== null;
      const maxUses = hasMaxUses ? Math.floor(Number(data.maxUses)) : undefined;

      if (hasMaxUses && (!Number.isFinite(maxUses!) || maxUses! < 1 || timesUsed >= maxUses!)) {
        throw new Error('GIFT_LIMIT_REACHED');
      }

      if (data.expiresAt) {
        const expMs =
          typeof data.expiresAt?.toMillis === 'function'
            ? data.expiresAt.toMillis()
            : Date.parse(String(data.expiresAt));
        if (Number.isFinite(expMs) && expMs <= Date.now()) {
          throw new Error('GIFT_EXPIRED');
        }
      }

      if (data.active !== true) {
        throw new Error('GIFT_INACTIVE');
      }

      if (claimSnap.exists()) {
        throw new Error('ALREADY_REDEEMED');
      }

      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }

      const userData = userSnap.data();
      if (userData.isBlocked) {
        throw new Error('USER_BLOCKED');
      }

      const rewardType: 'coins' | 'balance' = data.type === 'balance' ? 'balance' : 'coins';
      const rawReward = Math.min(100000, Math.max(1, Number(data.amount || 0)));
      const rewardAmount = rewardType === 'coins' ? Math.floor(rawReward) : Number(rawReward.toFixed(2));
      const nextTimesUsed = timesUsed + 1;
      const shouldDeactivate = maxUses !== undefined && nextTimesUsed >= maxUses;

      // 1. Atomic per-user deterministic claim lock (prevents concurrent & repeat redemptions)
      transaction.set(claimRef, {
        id: authUid,
        code: cleanCode,
        userId: authUid,
        rewardType,
        rewardAmount,
        claimedAt: serverTimestamp()
      });

      // 2. Atomic increment & auto-deactivate when maxUses is reached
      transaction.update(giftRef, {
        timesUsed: nextTimesUsed,
        active: shouldDeactivate ? false : true,
        updatedAt: serverTimestamp()
      });

      // 3. Credit user coins or balance atomically inside the same transaction
      if (rewardType === 'coins') {
        const currCoins = Math.floor(Number(userData.coins || 0));
        transaction.update(userRef, {
          coins: currCoins + rewardAmount,
          lastGiftClaimCode: cleanCode,
          updatedAt: serverTimestamp()
        });
      } else {
        const currBal = Number(userData.balance || 0);
        const nextBal = Math.max(0, Number((currBal + rewardAmount).toFixed(2)));
        transaction.update(userRef, {
          balance: nextBal,
          lastGiftClaimCode: cleanCode,
          updatedAt: serverTimestamp()
        });
      }

      // 4. Record transaction ledger entry atomically
      transaction.set(txRef, {
        id: txId,
        userId: authUid,
        type: 'gift_code',
        title: truncateStr(expectedTitle, 240, 'গিফট কোড রিওয়ার্ড'),
        amount: rewardAmount,
        date: truncateStr(
          'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
          80,
          'আজ'
        ),
        status: 'completed',
        refId: cleanCode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      return {
        rewardType,
        rewardAmount,
        description: (data.description as string) || ''
      };
    });

    const successMsg = result.rewardType === 'coins'
      ? `অভিনন্দন! "${cleanCode}" কোড সফলভাবে রিডিম হয়েছে। +${result.rewardAmount} কয়েন আপনার কয়েন ওয়ালেটে যুক্ত হয়েছে!`
      : `অভিনন্দন! "${cleanCode}" কোড সফলভাবে রিডিম হয়েছে। +৳${result.rewardAmount} নগদ টাকা আপনার মূল ব্যালেন্সে যুক্ত হয়েছে!`;

    return {
      success: true,
      message: successMsg,
      type: result.rewardType,
      amount: result.rewardAmount,
      description: result.description
    };
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    const fbCode = (err as { code?: string })?.code || '';
    if (code === 'GIFT_NOT_FOUND') {
      return { success: false, message: 'অবৈধ গিফট কোড! কোডটি সঠিক কিনা যাচাই করুন অথবা অ্যাডমিনের নতুন কোডের জন্য অপেক্ষা করুন।' };
    }
    if (code === 'GIFT_EXPIRED') {
      return { success: false, message: 'এই গিফট কোডটির মেয়াদ শেষ হয়ে গেছে!' };
    }
    if (code === 'GIFT_INACTIVE') {
      return { success: false, message: 'এই গিফট কোডটি বর্তমানে নিষ্ক্রিয় রয়েছে!' };
    }
    if (code === 'GIFT_LIMIT_REACHED') {
      return { success: false, message: 'এই গিফট কোডটির সর্বোচ্চ ব্যবহারের সীমা শেষ হয়ে গেছে এবং স্বয়ংক্রিয়ভাবে বন্ধ হয়ে গেছে!' };
    }
    if (code === 'ALREADY_REDEEMED') {
      return { success: false, message: 'আপনি ইতিমধ্যে এই গিফট কোডটি ব্যবহার করেছেন!' };
    }
    if (code === 'USER_NOT_FOUND') {
      return { success: false, message: 'ইউজার প্রোফাইল পাওয়া যায়নি। পুনরায় লগইন করে চেষ্টা করুন।' };
    }
    if (code === 'USER_BLOCKED') {
      return { success: false, message: 'আপনার অ্যাকাউন্ট সাময়িকভাবে স্থগিত থাকায় গিফট কোড রিডিম করা সম্ভব নয়।' };
    }
    if (fbCode === 'permission-denied' || fbCode === 'failed-precondition') {
      return { success: false, message: 'গিফট কোডটি এই মুহূর্তে গ্রহণযোগ্য নয় (ইতিমধ্যে ব্যবহৃত, মেয়াদোত্তীর্ণ বা সীমা শেষ হয়ে গেছে)।' };
    }
    handleFirestoreError(err, OperationType.WRITE, `gift_codes/${cleanCode}`);
  }
}

// ============================================================================
// DIRECT SUPPORT MESSAGES INBOX (CONTACT & SUPPORT FORM -> ADMIN INBOX)
// ============================================================================
export async function createFirestoreSupportMessage(msg: SupportMessageItem): Promise<void> {
  const id = sanitizeId(msg.id);
  const path = `supportMessages/${id}`;
  const cleanContact = truncateStr(msg.contact, 120, 'N/A');
  const payload: Record<string, unknown> = {
    id,
    userName: truncateStr(msg.userName, 100, 'ব্যবহারকারী'),
    contact: cleanContact.length >= 3 ? cleanContact : 'N/A',
    subject: truncateStr(msg.subject, 200, 'সরাসরি সাপোর্ট মেসেজ'),
    message: truncateStr(msg.message, 2000, 'বার্তা'),
    status: 'new',
    archived: false,
    date: truncateStr(msg.date, 80, 'আজ'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (auth.currentUser?.uid) {
    payload.userId = sanitizeId(auth.currentUser.uid);
  }

  try {
    await setDoc(doc(db, 'supportMessages', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdateSupportMessageStatus(
  messageId: string,
  status: 'new' | 'read' | 'resolved'
): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(messageId);
  const path = `supportMessages/${id}`;
  try {
    await updateDoc(doc(db, 'supportMessages', id), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminArchiveSupportMessage(
  messageId: string,
  archived = true
): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(messageId);
  const path = `supportMessages/${id}`;
  const archivedAt = archived
    ? truncateStr(
        'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
        80,
        'আজ'
      )
    : '';
  try {
    await updateDoc(doc(db, 'supportMessages', id), {
      archived,
      archivedAt,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteSupportMessage(messageId: string): Promise<void> {
  assertAuthorizedAdmin();
  const id = sanitizeId(messageId);
  const path = `supportMessages/${id}`;
  try {
    await deleteDoc(doc(db, 'supportMessages', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// DYNAMIC ADS MANAGER CONFIGURATION (siteSettings/adsConfig)
// ============================================================================
export const ALL_AD_BOX_KEYS: AdBoxKey[] = [
  'smartLink',
  'banner300x250',
  'banner468x60',
  'banner160x300',
  'banner160x600',
  'banner320x50',
  'banner728x90',
  'nativeBanner',
  'socialBar',
  'popunder'
];

const VALID_AD_BOX_KEY_SET = new Set<string>(ALL_AD_BOX_KEYS);

export const TASK_AD_SLOT_KEYS: TaskAdSlotKey[] = [
  'banner300x250',
  'banner468x60',
  'banner160x300',
  'banner160x600',
  'banner320x50',
  'banner728x90',
  'nativeBanner'
];

const VALID_TASK_AD_SLOT_SET = new Set<string>(TASK_AD_SLOT_KEYS);

function sanitizeAdCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 20000) : '';
}

function sanitizeVisibleBoxes(raw: unknown): AdBoxKey[] {
  if (!Array.isArray(raw)) {
    return [...ALL_AD_BOX_KEYS];
  }
  const seen = new Set<AdBoxKey>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_AD_BOX_KEY_SET.has(item)) {
      seen.add(item as AdBoxKey);
    }
  }
  return Array.from(seen).slice(0, 10);
}

function sanitizeTaskAdInterval(raw: unknown): 1 | 2 | 3 {
  const num = Number(raw);
  return num === 1 ? 1 : num === 3 ? 3 : 2;
}

function sanitizeTaskAdCount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return Math.min(20, Math.max(0, Math.floor(num)));
}

function sanitizeTaskAdSlot(raw: unknown): TaskAdSlotKey {
  if (typeof raw === 'string' && VALID_TASK_AD_SLOT_SET.has(raw)) {
    return raw as TaskAdSlotKey;
  }
  return 'banner300x250';
}

export const DEFAULT_ADS_CONFIG: AdsConfig = {
  adsEnabled: false,
  smartLinkEnabled: false,
  smartLinkUrl: '',
  bannerEnabled: false,
  bannerCode: '',
  banner300x250Enabled: false,
  banner300x250Code: '',
  banner468x60Enabled: false,
  banner468x60Code: '',
  banner160x300Enabled: false,
  banner160x300Code: '',
  banner160x600Enabled: false,
  banner160x600Code: '',
  banner320x50Enabled: false,
  banner320x50Code: '',
  banner728x90Enabled: false,
  banner728x90Code: '',
  nativeBannerEnabled: false,
  nativeBannerCode: '',
  socialBarEnabled: false,
  socialBarCode: '',
  popunderEnabled: false,
  popunderCode: '',
  visibleBoxes: [...ALL_AD_BOX_KEYS],
  taskAdInterval: 2,
  taskAdCount: 1,
  taskAdSlot: 'banner300x250',
  quizAdInterval: 2,
  quizAdCount: 1
};

export function sanitizeExternalHttpUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().slice(0, 1000);
  } catch {
    return '';
  }
}

export async function saveAdsConfigToFirestore(config: AdsConfig): Promise<AdsConfig> {
  const adminUser = assertAuthorizedAdmin();
  const path = 'siteSettings/adsConfig';
  const rawSmartUrl = (config.smartLinkUrl || '').trim();
  let safeSmartUrl = '';

  if (rawSmartUrl) {
    safeSmartUrl = sanitizeExternalHttpUrl(rawSmartUrl);
    if (!safeSmartUrl) {
      throw new Error(
        'অনুগ্রহ করে সঠিক Smart Link URL দিন (অবশ্যই http:// বা https:// দিয়ে শুরু হতে হবে)। / Please enter a valid http:// or https:// Smart Link URL.'
      );
    }
  }

  const clean300x250Code = sanitizeAdCode(config.banner300x250Code ?? config.bannerCode);
  const enabled300x250 = Boolean(config.banner300x250Enabled ?? config.bannerEnabled);
  const visibleBoxes = sanitizeVisibleBoxes(config.visibleBoxes);
  const taskAdInterval = sanitizeTaskAdInterval(config.taskAdInterval);
  const taskAdCount = sanitizeTaskAdCount(config.taskAdCount ?? config.quizAdCount);
  const taskAdSlot = sanitizeTaskAdSlot(config.taskAdSlot);
  const quizAdInterval = taskAdInterval;
  const quizAdCount = taskAdCount;

  const payload = {
    id: 'adsConfig',
    adsEnabled: Boolean(config.adsEnabled),
    smartLinkEnabled: Boolean(config.smartLinkEnabled),
    smartLinkUrl: safeSmartUrl,
    bannerEnabled: enabled300x250,
    bannerCode: clean300x250Code,
    banner300x250Enabled: enabled300x250,
    banner300x250Code: clean300x250Code,
    banner468x60Enabled: Boolean(config.banner468x60Enabled),
    banner468x60Code: sanitizeAdCode(config.banner468x60Code),
    banner160x300Enabled: Boolean(config.banner160x300Enabled),
    banner160x300Code: sanitizeAdCode(config.banner160x300Code),
    banner160x600Enabled: Boolean(config.banner160x600Enabled),
    banner160x600Code: sanitizeAdCode(config.banner160x600Code),
    banner320x50Enabled: Boolean(config.banner320x50Enabled),
    banner320x50Code: sanitizeAdCode(config.banner320x50Code),
    banner728x90Enabled: Boolean(config.banner728x90Enabled),
    banner728x90Code: sanitizeAdCode(config.banner728x90Code),
    nativeBannerEnabled: Boolean(config.nativeBannerEnabled),
    nativeBannerCode: sanitizeAdCode(config.nativeBannerCode),
    socialBarEnabled: Boolean(config.socialBarEnabled),
    socialBarCode: sanitizeAdCode(config.socialBarCode),
    popunderEnabled: Boolean(config.popunderEnabled),
    popunderCode: sanitizeAdCode(config.popunderCode),
    visibleBoxes,
    taskAdInterval,
    taskAdCount,
    taskAdSlot,
    quizAdInterval,
    quizAdCount,
    updatedBy: sanitizeId(adminUser.uid),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'siteSettings', 'adsConfig'), payload);
    return {
      adsEnabled: payload.adsEnabled,
      smartLinkEnabled: payload.smartLinkEnabled,
      smartLinkUrl: payload.smartLinkUrl,
      bannerEnabled: payload.bannerEnabled,
      bannerCode: payload.bannerCode,
      banner300x250Enabled: payload.banner300x250Enabled,
      banner300x250Code: payload.banner300x250Code,
      banner468x60Enabled: payload.banner468x60Enabled,
      banner468x60Code: payload.banner468x60Code,
      banner160x300Enabled: payload.banner160x300Enabled,
      banner160x300Code: payload.banner160x300Code,
      banner160x600Enabled: payload.banner160x600Enabled,
      banner160x600Code: payload.banner160x600Code,
      banner320x50Enabled: payload.banner320x50Enabled,
      banner320x50Code: payload.banner320x50Code,
      banner728x90Enabled: payload.banner728x90Enabled,
      banner728x90Code: payload.banner728x90Code,
      nativeBannerEnabled: payload.nativeBannerEnabled,
      nativeBannerCode: payload.nativeBannerCode,
      socialBarEnabled: payload.socialBarEnabled,
      socialBarCode: payload.socialBarCode,
      popunderEnabled: payload.popunderEnabled,
      popunderCode: payload.popunderCode,
      visibleBoxes: payload.visibleBoxes,
      taskAdInterval: payload.taskAdInterval,
      taskAdCount: payload.taskAdCount,
      taskAdSlot: payload.taskAdSlot,
      quizAdInterval: payload.quizAdInterval,
      quizAdCount: payload.quizAdCount,
      updatedBy: payload.updatedBy,
      updatedAtMs: Date.now()
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAdsConfig(onUpdate: (config: AdsConfig) => void): () => void {
  const ref = doc(db, 'siteSettings', 'adsConfig');
  return onSnapshot(
    ref,
    snap => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_ADS_CONFIG);
        return;
      }
      const data = snap.data();
      const rawUrl = typeof data.smartLinkUrl === 'string' ? data.smartLinkUrl : '';
      const updatedAtMs =
        typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : undefined;

      // Backward compatibility: fall back to legacy bannerEnabled / bannerCode for Banner 300x250
      const resolved300x250Enabled =
        typeof data.banner300x250Enabled === 'boolean'
          ? data.banner300x250Enabled
          : Boolean(data.bannerEnabled);
      const resolved300x250Code =
        typeof data.banner300x250Code === 'string'
          ? data.banner300x250Code.slice(0, 20000)
          : typeof data.bannerCode === 'string'
            ? data.bannerCode.slice(0, 20000)
            : '';

      onUpdate({
        adsEnabled: Boolean(data.adsEnabled),
        smartLinkEnabled: Boolean(data.smartLinkEnabled),
        smartLinkUrl: sanitizeExternalHttpUrl(rawUrl),
        bannerEnabled: resolved300x250Enabled,
        bannerCode: resolved300x250Code,
        banner300x250Enabled: resolved300x250Enabled,
        banner300x250Code: resolved300x250Code,
        banner468x60Enabled: Boolean(data.banner468x60Enabled),
        banner468x60Code: typeof data.banner468x60Code === 'string' ? data.banner468x60Code.slice(0, 20000) : '',
        banner160x300Enabled: Boolean(data.banner160x300Enabled),
        banner160x300Code: typeof data.banner160x300Code === 'string' ? data.banner160x300Code.slice(0, 20000) : '',
        banner160x600Enabled: Boolean(data.banner160x600Enabled),
        banner160x600Code: typeof data.banner160x600Code === 'string' ? data.banner160x600Code.slice(0, 20000) : '',
        banner320x50Enabled: Boolean(data.banner320x50Enabled),
        banner320x50Code: typeof data.banner320x50Code === 'string' ? data.banner320x50Code.slice(0, 20000) : '',
        banner728x90Enabled: Boolean(data.banner728x90Enabled),
        banner728x90Code: typeof data.banner728x90Code === 'string' ? data.banner728x90Code.slice(0, 20000) : '',
        nativeBannerEnabled: Boolean(data.nativeBannerEnabled),
        nativeBannerCode: typeof data.nativeBannerCode === 'string' ? data.nativeBannerCode.slice(0, 20000) : '',
        socialBarEnabled: Boolean(data.socialBarEnabled),
        socialBarCode: typeof data.socialBarCode === 'string' ? data.socialBarCode.slice(0, 20000) : '',
        popunderEnabled: Boolean(data.popunderEnabled),
        popunderCode: typeof data.popunderCode === 'string' ? data.popunderCode.slice(0, 20000) : '',
        visibleBoxes: sanitizeVisibleBoxes(data.visibleBoxes),
        taskAdInterval: sanitizeTaskAdInterval(data.taskAdInterval),
        taskAdCount: sanitizeTaskAdCount(
          typeof data.taskAdCount === 'number' ? data.taskAdCount : data.quizAdCount
        ),
        taskAdSlot: sanitizeTaskAdSlot(data.taskAdSlot),
        quizAdInterval: sanitizeTaskAdInterval(data.taskAdInterval),
        quizAdCount: sanitizeTaskAdCount(
          typeof data.taskAdCount === 'number' ? data.taskAdCount : data.quizAdCount
        ),
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        updatedAtMs
      });
    },
    err => {
      console.warn('Ads config live listener notice:', err);
    }
  );
}

// ============================================================================
// ADMIN-ONLY AI SUPPORT SETTINGS (admin_secrets/ai_support + siteSettings/aiStatus)
// ============================================================================
export const VALID_AI_PROVIDERS: ReadonlySet<AiSupportProvider> = new Set([
  'gemini',
  'groq',
  'openrouter'
]);

export const DEFAULT_AI_SUPPORT_CONFIG: AiSupportAdminConfig = {
  enabled: true,
  provider: 'gemini',
  apiKey: ''
};

export function sanitizeAiProvider(raw: unknown): AiSupportProvider {
  if (typeof raw === 'string' && VALID_AI_PROVIDERS.has(raw as AiSupportProvider)) {
    return raw as AiSupportProvider;
  }
  return 'gemini';
}

export function inferAiProviderFromKey(key: string): AiSupportProvider | null {
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (/^(?:AIza|AQ)/i.test(trimmed)) return 'gemini';
  if (/^gsk_/i.test(trimmed)) return 'groq';
  if (/^sk-or-/i.test(trimmed)) return 'openrouter';
  return null;
}

export function unpackAiSupportKeys(
  rawApiKey: string,
  fallbackProvider: AiSupportProvider
): { geminiApiKey: string; groqApiKey: string; openrouterApiKey: string } {
  const trimmed = (rawApiKey || '').trim();
  const result = { geminiApiKey: '', groqApiKey: '', openrouterApiKey: '' };
  if (!trimmed) return result;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        gemini?: unknown;
        groq?: unknown;
        openrouter?: unknown;
        g?: unknown;
        q?: unknown;
        o?: unknown;
      };
      result.geminiApiKey = typeof (parsed.gemini ?? parsed.g) === 'string' ? String(parsed.gemini ?? parsed.g).trim() : '';
      result.groqApiKey = typeof (parsed.groq ?? parsed.q) === 'string' ? String(parsed.groq ?? parsed.q).trim() : '';
      result.openrouterApiKey = typeof (parsed.openrouter ?? parsed.o) === 'string' ? String(parsed.openrouter ?? parsed.o).trim() : '';
      return result;
    } catch {
      // Treat malformed JSON as literal key string
    }
  }

  const inferred = inferAiProviderFromKey(trimmed) || fallbackProvider;
  if (inferred === 'groq') {
    result.groqApiKey = trimmed;
  } else if (inferred === 'openrouter') {
    result.openrouterApiKey = trimmed;
  } else {
    result.geminiApiKey = trimmed;
  }
  return result;
}

export function packAiSupportKeys(
  provider: AiSupportProvider,
  keys: { geminiApiKey?: string; groqApiKey?: string; openrouterApiKey?: string }
): string {
  const gemini = (keys.geminiApiKey || '').trim();
  const groq = (keys.groqApiKey || '').trim();
  const openrouter = (keys.openrouterApiKey || '').trim();

  if (!gemini && !groq && !openrouter) return '';
  if (gemini && !groq && !openrouter && provider === 'gemini') return gemini.slice(0, 512);
  if (groq && !gemini && !openrouter && provider === 'groq') return groq.slice(0, 512);
  if (openrouter && !gemini && !groq && provider === 'openrouter') return openrouter.slice(0, 512);

  const payload: Record<string, string> = {};
  if (gemini) payload.gemini = gemini;
  if (groq) payload.groq = groq;
  if (openrouter) payload.openrouter = openrouter;

  const encoded = JSON.stringify(payload);
  if (encoded.length <= 512) return encoded;

  // Keep under Firestore 512-byte limit while prioritizing Gemini + Groq backup
  const priorityPayload: Record<string, string> = {};
  if (gemini) priorityPayload.gemini = gemini;
  if (groq) priorityPayload.groq = groq;
  const priorityEncoded = JSON.stringify(priorityPayload);
  if (priorityEncoded.length <= 512) return priorityEncoded;

  const activeSingle =
    provider === 'groq'
      ? groq || gemini || openrouter
      : provider === 'openrouter'
        ? openrouter || gemini || groq
        : gemini || groq || openrouter;
  return activeSingle.slice(0, 512);
}

export async function getAiSupportConfigFromFirestore(): Promise<AiSupportAdminConfig> {
  if (!isAuthorizedAdminUser()) {
    return DEFAULT_AI_SUPPORT_CONFIG;
  }
  const secretRef = doc(db, 'admin_secrets', 'ai_support');
  try {
    const snap = await getDocWithOfflineRetry(secretRef);
    if (snap.exists()) {
      const data = snap.data();
      const provider = sanitizeAiProvider(data.provider);
      const rawKey = typeof data.apiKey === 'string' ? data.apiKey.slice(0, 512) : '';
      const unpacked = unpackAiSupportKeys(rawKey, provider);
      const activeKey =
        provider === 'groq'
          ? unpacked.groqApiKey || unpacked.geminiApiKey
          : provider === 'openrouter'
            ? unpacked.openrouterApiKey || unpacked.geminiApiKey
            : unpacked.geminiApiKey || unpacked.groqApiKey;
      return {
        enabled: typeof data.enabled === 'boolean' ? data.enabled : true,
        provider,
        apiKey: activeKey,
        geminiApiKey: unpacked.geminiApiKey,
        groqApiKey: unpacked.groqApiKey,
        openrouterApiKey: unpacked.openrouterApiKey,
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        updatedAtMs:
          typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : undefined
      };
    }
  } catch (error) {
    console.warn('AI support secret config read notice:', error);
  }

  try {
    const statusSnap = await getDocWithOfflineRetry(doc(db, 'siteSettings', 'aiStatus'));
    if (statusSnap.exists()) {
      const data = statusSnap.data();
      return {
        enabled: typeof data.enabled === 'boolean' ? data.enabled : true,
        provider: sanitizeAiProvider(data.provider),
        apiKey: '',
        geminiApiKey: '',
        groqApiKey: '',
        openrouterApiKey: '',
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        updatedAtMs:
          typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : undefined
      };
    }
  } catch {
    // Ignore fallback read notice
  }

  return DEFAULT_AI_SUPPORT_CONFIG;
}

export async function saveAiSupportConfigToFirestore(
  config: AiSupportAdminConfig
): Promise<AiSupportAdminConfig> {
  const adminUser = assertAuthorizedAdmin();
  const cleanProvider = sanitizeAiProvider(config.provider);
  const directKey = (config.apiKey || '').trim();
  const unpackedFallback = unpackAiSupportKeys(directKey, cleanProvider);

  const geminiKey = (
    config.geminiApiKey !== undefined ? config.geminiApiKey : unpackedFallback.geminiApiKey
  ).trim();
  const groqKey = (
    config.groqApiKey !== undefined ? config.groqApiKey : unpackedFallback.groqApiKey
  ).trim();
  const openrouterKey = (
    config.openrouterApiKey !== undefined ? config.openrouterApiKey : unpackedFallback.openrouterApiKey
  ).trim();

  const packedApiKey = packAiSupportKeys(cleanProvider, {
    geminiApiKey: geminiKey,
    groqApiKey: groqKey,
    openrouterApiKey: openrouterKey
  });
  const activeKey =
    cleanProvider === 'groq'
      ? groqKey || geminiKey
      : cleanProvider === 'openrouter'
        ? openrouterKey || geminiKey
        : geminiKey || groqKey;

  const cleanEnabled = Boolean(config.enabled);
  const adminUid = sanitizeId(adminUser.uid);

  const batch = writeBatch(db);
  batch.set(doc(db, 'admin_secrets', 'ai_support'), {
    id: 'ai_support',
    enabled: cleanEnabled,
    provider: cleanProvider,
    apiKey: packedApiKey,
    updatedBy: adminUid,
    updatedAt: serverTimestamp()
  });
  batch.set(doc(db, 'siteSettings', 'aiStatus'), {
    id: 'aiStatus',
    enabled: cleanEnabled,
    provider: cleanProvider,
    hasKey: Boolean(packedApiKey),
    updatedBy: adminUid,
    updatedAt: serverTimestamp()
  });

  try {
    await batch.commit();
    return {
      enabled: cleanEnabled,
      provider: cleanProvider,
      apiKey: activeKey,
      geminiApiKey: geminiKey,
      groqApiKey: groqKey,
      openrouterApiKey: openrouterKey,
      updatedBy: adminUid,
      updatedAtMs: Date.now()
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin_secrets/ai_support');
  }
}

// ============================================================================
// REFERRAL ATTRIBUTION, ANTI-ABUSE DETECTION & ADMIN REFERRAL GUARD
// ============================================================================
export async function ensureUserReferralCodeMapping(
  uid: string,
  refCode: string,
  name: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== uid) return;

  const safeUid = sanitizeId(uid);
  const safeShortCode = sanitizeId(refCode || uid.slice(0, 8).toUpperCase());
  const safeName = truncateStr(name, 100, 'MicroEarn Member');
  const keys = Array.from(new Set([safeUid, safeShortCode].filter(Boolean)));

  for (const codeKey of keys) {
    try {
      const codeRef = doc(db, 'referralCodes', codeKey);
      const snap = await getDocWithOfflineRetry(codeRef);
      if (!snap.exists()) {
        await setDoc(codeRef, {
          id: codeKey,
          referrerId: safeUid,
          referrerName: safeName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        const existingData = snap.data();
        if (existingData.referrerId === safeUid && existingData.referrerName !== safeName) {
          await updateDoc(codeRef, {
            referrerName: safeName,
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch {
      // Non-blocking lookup upsert
    }
  }
}

async function resolveReferrerLookup(
  rawCodeOrUid: string,
  newUserUid: string,
  newUserShortCode: string
): Promise<{ referrerId: string; referrerName: string } | null> {
  const clean = sanitizeReferralIdentifier(rawCodeOrUid);
  if (!clean || clean === newUserUid || clean === newUserShortCode) {
    return null;
  }

  const candidateIds = Array.from(new Set([clean, clean.toUpperCase()]));
  for (const key of candidateIds) {
    try {
      const codeSnap = await getDocWithOfflineRetry(doc(db, 'referralCodes', key));
      if (codeSnap.exists()) {
        const data = codeSnap.data();
        const referrerId = sanitizeId(String(data.referrerId || ''));
        if (referrerId && referrerId !== newUserUid) {
          return {
            referrerId,
            referrerName: truncateStr(String(data.referrerName || 'Referrer'), 100, 'Referrer')
          };
        }
      }
    } catch {
      // Continue trying candidate keys
    }
  }

  return null;
}

async function processNewUserReferralAttribution(
  newUserUid: string,
  newUserName: string,
  resolvedReferrer: { referrerId: string; referrerName: string } | null
): Promise<void> {
  const safeUid = sanitizeId(newUserUid);
  const safeNewName = truncateStr(newUserName, 100, 'MicroEarn Member');
  const nowMs = Date.now();

  let deviceHash = 'fp_fallback_device';
  let deviceMarkerId = 'DEV-FALLBACK';

  try {
    deviceHash = sanitizeId(await computeDeviceFingerprintHash());
  } catch {
    deviceHash = 'fp_fallback_device';
  }
  try {
    deviceMarkerId = sanitizeId(getOrCreatePersistentDeviceMarkerId());
  } catch {
    deviceMarkerId = 'DEV-FALLBACK';
  }

  // Non-blocking device record sync
  try {
    const deviceRef = doc(db, 'referralDevices', deviceHash);
    const deviceSnap = await getDocWithOfflineRetry(deviceRef);
    if (!deviceSnap.exists()) {
      await setDoc(deviceRef, {
        id: deviceHash,
        firstUserId: safeUid,
        accountCount: 1,
        lastSignupAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(deviceRef, {
        accountCount: increment(1),
        lastSignupAtMs: nowMs,
        updatedAt: serverTimestamp()
      });
    }
  } catch {
    // Non-blocking telemetry only
  }

  recordKnownLocalAccount(safeUid);
  recordLastLocalSignupMs(nowMs);

  // If no valid external referrer exists, no referral record or referrer bonus is created
  if (!resolvedReferrer || !resolvedReferrer.referrerId || resolvedReferrer.referrerId === safeUid) {
    return;
  }

  const referrerId = sanitizeId(resolvedReferrer.referrerId);
  const referrerName = truncateStr(resolvedReferrer.referrerName, 100, 'Referrer');
  const referralRef = doc(db, 'referrals', safeUid);

  try {
    const existingRefSnap = await getDocWithOfflineRetry(referralRef);
    if (existingRefSnap.exists()) {
      return; // Strictly prevent duplicate referral attribution for the same new user
    }
  } catch {
    // Proceed cleanly; Firestore rules also block overwrite
  }

  const dateStr = truncateStr(
    'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
    80,
    'আজ'
  );
  const txId = sanitizeId(
    'TX-REF-' + Date.now().toString(36).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900)
  );

  try {
    const batch = writeBatch(db);
    batch.set(referralRef, {
      id: safeUid,
      referrerId,
      referrerName,
      referredUserId: safeUid,
      referredUserName: safeNewName,
      deviceHash,
      deviceMarkerId,
      suspicionReasons: [],
      bonusAmount: 2,
      bonusCredited: true,
      status: 'approved_auto',
      payoutTransactionId: txId,
      date: dateStr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.update(doc(db, 'users', referrerId), {
      balance: increment(2),
      referralsCount: increment(1),
      referralEarnings: increment(2),
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, 'transactions', txId), {
      id: txId,
      userId: referrerId,
      type: 'referral_bonus',
      title: truncateStr(`রেফারেল বোনাস (+৳২) — ${safeNewName}`, 240),
      amount: 2,
      date: dateStr,
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (error) {
    console.warn('Instant referral attribution notice:', error);
  }
}
