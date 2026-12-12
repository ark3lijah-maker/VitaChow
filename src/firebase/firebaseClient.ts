import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { DayLog, UserProfile } from '../types/nutrition';

const customAuthDomain =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN
    ? String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN)
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/.*$/, '')
    : '';

const effectiveFirebaseConfig = customAuthDomain
  ? { ...firebaseConfig, authDomain: customAuthDomain }
  : firebaseConfig;

const app = initializeApp(effectiveFirebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

export function isSameOriginAuthDomain(): boolean {
  if (typeof window === 'undefined') return false;
  return effectiveFirebaseConfig.authDomain.toLowerCase() === window.location.host.toLowerCase();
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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function consumeRedirectSignIn(): Promise<User | null> {
  try {
    const cred = await getRedirectResult(auth);
    return cred?.user ?? null;
  } catch (err) {
    throw err;
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  // On iOS Home Screen PWA with same-origin authDomain configured, redirect stays inside the app seamlessly.
  if (isIOSDevice() && isStandalonePWA() && isSameOriginAuthDomain()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
      isSameOriginAuthDomain()
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function formatFirestoreErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Cloud sync error.');
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error) {
      return parsed.error;
    }
  } catch {
    // not JSON, return raw message
  }
  return raw;
}

/**
 * Sanitizes UserProfile to strictly match firebase-blueprint.json & firestore.rules.
 */
export function sanitizeProfileForFirestore(p: UserProfile): UserProfile {
  const rawName = String(p.name || 'Player').trim().slice(0, 40) || 'Player';
  const age = Math.max(13, Math.min(100, Math.round(Number(p.age) || 26)));
  const gender = p.gender === 'male' || p.gender === 'female' || p.gender === 'other' ? p.gender : 'male';
  const heightCm = Math.max(100, Math.min(250, Number(p.heightCm) || 175));
  const weightKg = Math.max(30, Math.min(300, Number(p.weightKg) || 72));
  const validActivities = ['sedentary', 'light', 'moderate', 'active', 'very_active'] as const;
  const activityLevel = validActivities.includes(p.activityLevel) ? p.activityLevel : 'moderate';
  const rate = Math.max(-1.5, Math.min(1.5, Number(p.weightGoalLbsPerWeek) || 0));
  const proteinPct = Math.max(5, Math.min(80, Math.round(Number(p.macroRatios?.proteinPct) || 30)));
  const carbsPct = Math.max(5, Math.min(80, Math.round(Number(p.macroRatios?.carbsPct) || 40)));
  const fatPct = Math.max(5, Math.min(80, Math.round(Number(p.macroRatios?.fatPct) || 30)));

  return {
    name: rawName,
    age,
    gender,
    heightCm,
    weightKg,
    activityLevel,
    weightGoalLbsPerWeek: rate as UserProfile['weightGoalLbsPerWeek'],
    macroRatios: { proteinPct, carbsPct, fatPct },
    waterUnit: p.waterUnit === 'oz' ? 'oz' : 'ml',
    stepGoal: Math.max(500, Math.min(100000, Math.round(Number(p.stepGoal) || 8000))),
    birthdayMonth: Math.max(1, Math.min(12, Math.round(Number(p.birthdayMonth) || 12))),
    birthdayDay: Math.max(1, Math.min(31, Math.round(Number(p.birthdayDay) || 7))),
    useImperialUnits: Boolean(p.useImperialUnits),
  };
}

export function buildUserAccountPayload(
  uid: string,
  state: {
    profile: UserProfile;
    activeCharacterId: string;
    characterXpMap: Record<string, number>;
    coins: number;
    unlockedCosmetics: string[];
    equippedCosmetics: Record<string, string | undefined>;
    showCosmetics: boolean;
    bonusStreakDays: number;
  },
  isCreate: boolean,
  existingCreatedAt?: unknown
) {
  const cleanEquipped: Record<string, string> = {};
  for (const slot of ['head', 'shoulders', 'eyewear', 'aura']) {
    const val = state.equippedCosmetics?.[slot];
    if (typeof val === 'string' && val.length > 0 && val.length <= 64) {
      cleanEquipped[slot] = val;
    }
  }

  const cleanXpMap: Record<string, number> = {};
  for (const [k, v] of Object.entries(state.characterXpMap || {}).slice(0, 60)) {
    if (typeof k === 'string' && k.length > 0 && k.length <= 64) {
      cleanXpMap[k] = Math.max(0, Math.min(49000, Math.floor(Number(v) || 0)));
    }
  }

  return {
    ownerId: uid,
    profile: sanitizeProfileForFirestore(state.profile),
    activeCharacterId: String(state.activeCharacterId || 'char_35_vitachow_champion').slice(0, 64),
    characterXpMap: cleanXpMap,
    coins: Math.max(0, Math.min(1000000, Math.floor(Number(state.coins) || 0))),
    unlockedCosmetics: (state.unlockedCosmetics || [])
      .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64)
      .slice(0, 100),
    equippedCosmetics: cleanEquipped,
    showCosmetics: Boolean(state.showCosmetics),
    bonusStreakDays: Math.max(0, Math.min(5000, Math.floor(Number(state.bonusStreakDays) || 0))),
    createdAt: isCreate ? serverTimestamp() : existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildDayLogPayload(uid: string, log: DayLog) {
  const cleanEntries = (log.entries || []).slice(0, 80).map((e) => ({
    id: String(e.id || ''),
    name: String(e.name || 'Food').slice(0, 120),
    brand: e.brand ? String(e.brand).slice(0, 80) : '',
    meal: e.meal,
    servingSize: String(e.servingSize || '1 serving').slice(0, 60),
    servings: Math.max(0.1, Math.min(20, Number(e.servings) || 1)),
    calories: Math.max(0, Number(e.calories) || 0),
    protein: Math.max(0, Number(e.protein) || 0),
    carbs: Math.max(0, Number(e.carbs) || 0),
    fat: Math.max(0, Number(e.fat) || 0),
    fiber: Math.max(0, Number(e.fiber) || 0),
    sugar: Math.max(0, Number(e.sugar) || 0),
    micros: e.micros || {},
    source: e.source || 'manual',
    loggedAt: String(e.loggedAt || new Date().toISOString()),
  }));

  return {
    ownerId: uid,
    date: log.date,
    entries: cleanEntries,
    waterMl: Math.max(0, Math.min(25000, Number(log.waterMl) || 0)),
    steps: Math.max(0, Math.min(200000, Math.floor(Number(log.steps) || 0))),
    xpEarnedToday: Math.max(0, Math.min(200, Math.floor(Number(log.xpEarnedToday) || 0))),
    mealsRewarded: (log.mealsRewarded || []).slice(0, 4),
    bonusGoalsRewarded: (log.bonusGoalsRewarded || []).slice(0, 4),
    coinsAwarded: Math.max(0, Math.min(20, Math.floor(Number(log.coinsAwarded) || 0))),
    updatedAt: serverTimestamp(),
  };
}
