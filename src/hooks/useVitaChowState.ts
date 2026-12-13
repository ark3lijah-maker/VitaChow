import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import type {
  CosmeticItem,
  CosmeticSlot,
  DayLog,
  FoodEntry,
  HolidayEvent,
  MealType,
  Micronutrients,
  UserProfile,
} from '../types/nutrition';
import {
  calculateDailyNutritionTargets,
  emptyMicronutrients,
} from '../utils/nutritionCalculator';
import { ALL_CHARACTERS, MAX_CHARACTER_XP } from '../data/charactersSpec';
import { COSMETICS_CATALOG } from '../data/cosmeticsCatalog';
import {
  auth,
  buildDayLogPayload,
  buildUserAccountPayload,
  consumeRedirectSignIn,
  db,
  formatFirestoreErrorMessage,
  handleFirestoreError,
  isIOSDevice,
  isSameOriginAuthDomain,
  isStandalonePWA,
  OperationType,
  sanitizeProfileForFirestore,
  signInWithGoogle,
  signOutUser,
} from '../firebase/firebaseClient';

const GUEST_STORAGE_KEY = 'vitachow_state_v1';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface PersistedVitaChowState {
  profile: UserProfile;
  logsByDate: Record<string, DayLog>;
  activeCharacterId: string;
  characterXpMap: Record<string, number>;
  coins: number;
  unlockedCosmetics: string[];
  equippedCosmetics: Partial<Record<CosmeticSlot, string>>;
  showCosmetics: boolean;
  bonusStreakDays: number;
}

const DEFAULT_PROFILE: UserProfile = {
  name: 'Player',
  age: 26,
  gender: 'male',
  heightCm: 175,
  weightKg: 72,
  activityLevel: 'moderate',
  weightGoalLbsPerWeek: 0,
  macroRatios: {
    proteinPct: 30,
    carbsPct: 40,
    fatPct: 30,
  },
  waterUnit: 'ml',
  stepGoal: 8000,
  birthdayMonth: 12,
  birthdayDay: 7,
  useImperialUnits: false,
};

function createEmptyDayLog(date: string): DayLog {
  return {
    date,
    entries: [],
    waterMl: 0,
    steps: 0,
    xpEarnedToday: 0,
    mealsRewarded: [],
    bonusGoalsRewarded: [],
    coinsAwarded: 0,
  };
}

function getStorageKey(uid: string | null): string {
  return uid ? `${GUEST_STORAGE_KEY}_${uid}` : GUEST_STORAGE_KEY;
}

function loadStateFromStorage(uid: string | null): PersistedVitaChowState {
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedVitaChowState>;
      return {
        profile: { ...DEFAULT_PROFILE, ...(parsed.profile || {}) },
        logsByDate: parsed.logsByDate || {},
        activeCharacterId: parsed.activeCharacterId || ALL_CHARACTERS[34].id,
        characterXpMap: parsed.characterXpMap || {},
        coins: typeof parsed.coins === 'number' ? parsed.coins : 30,
        unlockedCosmetics: Array.isArray(parsed.unlockedCosmetics) ? parsed.unlockedCosmetics : [],
        equippedCosmetics: parsed.equippedCosmetics || {},
        showCosmetics: typeof parsed.showCosmetics === 'boolean' ? parsed.showCosmetics : true,
        bonusStreakDays: typeof parsed.bonusStreakDays === 'number' ? parsed.bonusStreakDays : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    profile: DEFAULT_PROFILE,
    logsByDate: {},
    activeCharacterId: ALL_CHARACTERS[34].id,
    characterXpMap: {},
    coins: 30,
    unlockedCosmetics: [],
    equippedCosmetics: {},
    showCosmetics: true,
    bonusStreakDays: 0,
  };
}

function computeStreakDays(logsByDate: Record<string, DayLog>, bonusStreakDays: number): number {
  const today = new Date();
  let count = 0;

  for (let offset = 0; offset < 1200; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const log = logsByDate[key];
    const hasActivity = Boolean(
      log && (log.entries.length > 0 || log.waterMl > 0 || log.steps > 0)
    );
    if (hasActivity) {
      count++;
    } else if (offset === 0) {
      continue;
    } else {
      break;
    }
  }

  return count + Math.max(0, bonusStreakDays);
}

export interface DailyShopState {
  date: string;
  yearTwoActive: boolean;
  items: CosmeticItem[];
  dailyDropRarity?: 'none' | 'mythic' | 'legendary' | 'both';
}

export type UndoActionKind = 'water' | 'steps' | 'food';

export interface UndoActionSummary {
  kind: UndoActionKind;
  label: string;
  meal?: MealType;
}

interface UndoRecord {
  kind: UndoActionKind;
  date: string;
  label: string;
  meal?: MealType;
  prevWaterMl?: number;
  prevSteps?: number;
  prevEntries?: FoodEntry[];
  charId: string;
  xpDelta: number;
  addedMeals: MealType[];
  addedBonusGoals: ('water' | 'steps' | 'calories')[];
}

export interface MysteryRollOutcome {
  rolledRarity: 'legendary' | 'mythic' | 'epic' | 'rare' | 'common';
  item: CosmeticItem;
  isDuplicate: boolean;
  refundCoins: number;
  oddsText: string;
  rollCostCoins: number;
}

export function useVitaChowState() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [state, setState] = useState<PersistedVitaChowState>(() => loadStateFromStorage(null));
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateStr);
  const [dailyShop, setDailyShop] = useState<DailyShopState | null>(null);
  const [activeHolidays, setActiveHolidays] = useState<HolidayEvent[]>([]);
  const [recentUnlockBanner, setRecentUnlockBanner] = useState<CosmeticItem | null>(null);

  // Sync coordination refs (prevent echo jitter, lag, and race conditions)
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;

  const cloudHydratedRef = useRef(false);
  const accountExistsInCloudRef = useRef(false);
  const knownCloudDatesRef = useRef<Set<string>>(new Set());
  const accountDirtyRef = useRef(false);
  const dirtyDatesRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);

  const hydratedUidRef = useRef<string | null>(null);
  const authSessionSeqRef = useRef(0);
  const undoStacksRef = useRef<Record<UndoActionKind, UndoRecord[]>>({
    water: [],
    steps: [],
    food: [],
  });
  const [undoVersion, setUndoVersion] = useState(0);

  // Persist locally immediately (0ms lag), guarded against writing guest state into a newly signed-in uid key
  useEffect(() => {
    const uid = authUser?.uid ?? null;
    if (uid && hydratedUidRef.current !== uid) return;
    try {
      const key = getStorageKey(uid);
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state, authUser?.uid]);

  const fetchAllCloudDayLogs = useCallback(async (uid: string): Promise<Record<string, DayLog>> => {
    const cloudLogs: Record<string, DayLog> = {};
    const colRef = collection(db, 'users', uid, 'dayLogs');
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
    const pageSize = 150;

    for (let page = 0; page < 5; page++) {
      const q: Query<DocumentData> = cursor
        ? query(colRef, where('ownerId', '==', uid), startAfter(cursor), limit(pageSize))
        : query(colRef, where('ownerId', '==', uid), limit(pageSize));

      const snap: QuerySnapshot<DocumentData> | null = await getDocs(q).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/dayLogs`);
        return null;
      });
      if (!snap || snap.empty) break;

      snap.forEach((d) => {
        const docData = d.data() as Partial<DayLog>;
        if (docData?.date && /^\d{4}-\d{2}-\d{2}$/.test(docData.date)) {
          cloudLogs[docData.date] = {
            date: docData.date,
            entries: Array.isArray(docData.entries) ? docData.entries : [],
            waterMl: Number(docData.waterMl) || 0,
            steps: Number(docData.steps) || 0,
            xpEarnedToday: Number(docData.xpEarnedToday) || 0,
            mealsRewarded: Array.isArray(docData.mealsRewarded) ? docData.mealsRewarded : [],
            bonusGoalsRewarded: Array.isArray(docData.bonusGoalsRewarded)
              ? docData.bonusGoalsRewarded
              : [],
            coinsAwarded: Number(docData.coinsAwarded) || 0,
          };
          knownCloudDatesRef.current.add(docData.date);
        }
      });

      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }

    return cloudLogs;
  }, []);

  // Flush dirty account & dayLogs to Firestore cleanly in a single debounced batch
  const flushCloudSync = useCallback(async () => {
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !cloudHydratedRef.current) return;
    if (!accountDirtyRef.current && dirtyDatesRef.current.size === 0) return;
    if (flushingRef.current) return;

    flushingRef.current = true;
    setSyncStatus('syncing');

    try {
      const snapState = latestStateRef.current;
      const uid = user.uid;

      // 1. Sync user account doc first (required before dayLogs writes due to exists() rule)
      if (accountDirtyRef.current || !accountExistsInCloudRef.current) {
        const userRef = doc(db, 'users', uid);
        if (!accountExistsInCloudRef.current) {
          const payload = buildUserAccountPayload(uid, snapState, true);
          try {
            await setDoc(userRef, payload);
            accountExistsInCloudRef.current = true;
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
        } else {
          const fullPayload = buildUserAccountPayload(uid, snapState, false);
          try {
            await updateDoc(userRef, {
              profile: fullPayload.profile,
              activeCharacterId: fullPayload.activeCharacterId,
              characterXpMap: fullPayload.characterXpMap,
              coins: fullPayload.coins,
              unlockedCosmetics: fullPayload.unlockedCosmetics,
              equippedCosmetics: fullPayload.equippedCosmetics,
              showCosmetics: fullPayload.showCosmetics,
              bonusStreakDays: fullPayload.bonusStreakDays,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
          }
        }
        accountDirtyRef.current = false;
      }

      // 2. Sync only modified dayLogs documents (only clear each date after its write succeeds)
      const datesToSync = Array.from(dirtyDatesRef.current);

      for (const dateId of datesToSync) {
        const dayLog = snapState.logsByDate[dateId];
        if (!dayLog) {
          dirtyDatesRef.current.delete(dateId);
          continue;
        }
        const dayRef = doc(db, 'users', uid, 'dayLogs', dateId);
        const payload = buildDayLogPayload(uid, dayLog);

        if (knownCloudDatesRef.current.has(dateId)) {
          try {
            await updateDoc(dayRef, {
              entries: payload.entries,
              waterMl: payload.waterMl,
              steps: payload.steps,
              xpEarnedToday: payload.xpEarnedToday,
              mealsRewarded: payload.mealsRewarded,
              bonusGoalsRewarded: payload.bonusGoalsRewarded,
              coinsAwarded: payload.coinsAwarded,
              updatedAt: serverTimestamp(),
            });
            dirtyDatesRef.current.delete(dateId);
          } catch (err) {
            try {
              await setDoc(dayRef, payload);
              knownCloudDatesRef.current.add(dateId);
              dirtyDatesRef.current.delete(dateId);
            } catch {
              handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/dayLogs/${dateId}`);
            }
          }
        } else {
          try {
            await setDoc(dayRef, payload);
            knownCloudDatesRef.current.add(dateId);
            dirtyDatesRef.current.delete(dateId);
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}/dayLogs/${dateId}`);
          }
        }
      }

      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
      setAuthError(null);
    } catch (err) {
      setSyncStatus('error');
      setAuthError(formatFirestoreErrorMessage(err));
    } finally {
      flushingRef.current = false;
      // Only auto-retry if changes arrived while no error state is active
      if ((accountDirtyRef.current || dirtyDatesRef.current.size > 0) && !flushingRef.current) {
        if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = window.setTimeout(() => {
          flushCloudSync();
        }, 1200);
      }
    }
  }, []);

  const scheduleCloudFlush = useCallback(
    (delayMs = 850) => {
      if (!authUserRef.current || !cloudHydratedRef.current) return;
      setSyncStatus('syncing');
      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = window.setTimeout(() => {
        flushCloudSync();
      }, delayMs);
    },
    [flushCloudSync]
  );

  // Full bidirectional Cloud Sync (pushes any local account/log backups, then refreshes from Firestore)
  const syncNow = useCallback(async () => {
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !cloudHydratedRef.current) return;

    accountDirtyRef.current = true;
    const localDates = Object.keys(latestStateRef.current.logsByDate);
    for (const d of localDates) {
      if (!knownCloudDatesRef.current.has(d)) {
        dirtyDatesRef.current.add(d);
      }
    }

    await flushCloudSync();

    try {
      setSyncStatus('syncing');
      const uid = user.uid;
      const userRef = doc(db, 'users', uid);
      const [userSnap, cloudLogs] = await Promise.all([
        getDoc(userRef).catch((err) => {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
          return null;
        }),
        fetchAllCloudDayLogs(uid),
      ]);

      if (userSnap && userSnap.exists()) {
        const data = userSnap.data();
        setState((prev) => {
          const mergedLogs = { ...cloudLogs };
          // Keep any local dirty dates ahead of cloud
          for (const dirtyDate of dirtyDatesRef.current) {
            if (prev.logsByDate[dirtyDate]) {
              mergedLogs[dirtyDate] = prev.logsByDate[dirtyDate];
            }
          }
          return {
            profile: accountDirtyRef.current
              ? prev.profile
              : sanitizeProfileForFirestore({ ...DEFAULT_PROFILE, ...(data.profile || {}) }),
            logsByDate: mergedLogs,
            activeCharacterId: accountDirtyRef.current
              ? prev.activeCharacterId
              : data.activeCharacterId || prev.activeCharacterId,
            characterXpMap: accountDirtyRef.current
              ? prev.characterXpMap
              : data.characterXpMap || prev.characterXpMap,
            coins: accountDirtyRef.current
              ? prev.coins
              : typeof data.coins === 'number'
                ? data.coins
                : prev.coins,
            unlockedCosmetics: accountDirtyRef.current
              ? prev.unlockedCosmetics
              : Array.isArray(data.unlockedCosmetics)
                ? data.unlockedCosmetics
                : prev.unlockedCosmetics,
            equippedCosmetics: accountDirtyRef.current
              ? prev.equippedCosmetics
              : data.equippedCosmetics || prev.equippedCosmetics,
            showCosmetics: accountDirtyRef.current
              ? prev.showCosmetics
              : typeof data.showCosmetics === 'boolean'
                ? data.showCosmetics
                : prev.showCosmetics,
            bonusStreakDays: accountDirtyRef.current
              ? prev.bonusStreakDays
              : typeof data.bonusStreakDays === 'number'
                ? data.bonusStreakDays
                : prev.bonusStreakDays,
          };
        });
      }

      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
      setAuthError(null);
    } catch (err) {
      setSyncStatus('error');
      setAuthError(formatFirestoreErrorMessage(err));
    }
  }, [flushCloudSync, fetchAllCloudDayLogs]);

  // Flush pending writes when hiding/leaving tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushCloudSync();
      }
    };
    const handlePageHide = () => {
      flushCloudSync();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushCloudSync]);

  // Firebase Auth listener + Instant Cache & Parallel Cloud Hydration
  useEffect(() => {
    let active = true;

    consumeRedirectSignIn().catch((err) => {
      if (!active) return;
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not authorized in Firebase Auth. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (err instanceof Error && err.message) {
        setAuthError(err.message);
      }
    });

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      const sessionSeq = ++authSessionSeqRef.current;

      if (flushTimerRef.current) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }

      setAuthUser(user);
      setAuthReady(true);
      setCloudReady(false);
      setAuthError(null);
      cloudHydratedRef.current = false;
      accountDirtyRef.current = false;
      dirtyDatesRef.current.clear();
      knownCloudDatesRef.current.clear();
      undoStacksRef.current = { water: [], steps: [], food: [] };
      setUndoVersion((v) => v + 1);

      if (!user) {
        hydratedUidRef.current = null;
        accountExistsInCloudRef.current = false;
        setSyncStatus('local');
        setState(loadStateFromStorage(null));
        return;
      }

      const uid = user.uid;

      // Instant 0ms local cache hydration for returning users so UI updates immediately on sign-in
      const hasCachedAccount = Boolean(localStorage.getItem(getStorageKey(uid)));
      if (hasCachedAccount) {
        setState(loadStateFromStorage(uid));
      }
      hydratedUidRef.current = uid;
      setSyncStatus('syncing');

      try {
        const userRef = doc(db, 'users', uid);

        // Run user account + paginated all-days logs queries in parallel
        const [userSnap, cloudLogs] = await Promise.all([
          getDoc(userRef).catch((err) => {
            handleFirestoreError(err, OperationType.GET, `users/${uid}`);
            return null;
          }),
          fetchAllCloudDayLogs(uid),
        ]);

        if (!active || authSessionSeqRef.current !== sessionSeq) return;

        if (userSnap && userSnap.exists()) {
          accountExistsInCloudRef.current = true;
          const data = userSnap.data();

          // Safely preserve any unsynced pre-login guest dayLogs that have activity missing from cloud
          const guestState = loadStateFromStorage(null);
          const mergedLogs: Record<string, DayLog> = { ...cloudLogs };
          let mergedGuestCount = 0;

          for (const [dateId, guestLog] of Object.entries(guestState.logsByDate)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dateId)) continue;
            const guestHasActivity =
              guestLog.entries.length > 0 || guestLog.waterMl > 0 || guestLog.steps > 0;
            if (!guestHasActivity) continue;

            const existingCloud = mergedLogs[dateId];
            const cloudIsEmpty =
              !existingCloud ||
              (existingCloud.entries.length === 0 &&
                existingCloud.waterMl === 0 &&
                existingCloud.steps === 0);

            if (cloudIsEmpty) {
              mergedLogs[dateId] = guestLog;
              dirtyDatesRef.current.add(dateId);
              mergedGuestCount++;
            }
          }

          if (mergedGuestCount > 0) {
            try {
              localStorage.removeItem(getStorageKey(null));
            } catch {
              // ignore
            }
          }

          const hydrated: PersistedVitaChowState = {
            profile: sanitizeProfileForFirestore({
              ...DEFAULT_PROFILE,
              ...(data.profile || {}),
            }),
            logsByDate: mergedLogs,
            activeCharacterId: data.activeCharacterId || ALL_CHARACTERS[34].id,
            characterXpMap: data.characterXpMap || {},
            coins: typeof data.coins === 'number' ? data.coins : 30,
            unlockedCosmetics: Array.isArray(data.unlockedCosmetics)
              ? data.unlockedCosmetics
              : [],
            equippedCosmetics: data.equippedCosmetics || {},
            showCosmetics:
              typeof data.showCosmetics === 'boolean' ? data.showCosmetics : true,
            bonusStreakDays:
              typeof data.bonusStreakDays === 'number' ? data.bonusStreakDays : 0,
          };

          setState(hydrated);
          cloudHydratedRef.current = true;
          setCloudReady(true);

          if (dirtyDatesRef.current.size > 0) {
            setSyncStatus('syncing');
            setTimeout(() => {
              flushCloudSync();
            }, 150);
          } else {
            setSyncStatus('synced');
            setLastSyncedAt(Date.now());
          }
        } else {
          // Brand-new cloud account: preserve guest local state & seed cloud in a single batch
          const guestState = loadStateFromStorage(null);
          const nextProfile = {
            ...guestState.profile,
            name:
              guestState.profile.name === 'Player' && user.displayName
                ? user.displayName.slice(0, 40)
                : guestState.profile.name,
          };
          const initialCloudState: PersistedVitaChowState = {
            ...guestState,
            profile: nextProfile,
          };

          // Update UI immediately so first sign-in feels instant
          setState(initialCloudState);

          try {
            await setDoc(userRef, buildUserAccountPayload(uid, initialCloudState, true));
            accountExistsInCloudRef.current = true;
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }

          // Batch upload guest dayLogs (up to 30 most recent days) in 1 network round-trip
          const guestDates = Object.keys(initialCloudState.logsByDate).sort().slice(-30);
          if (guestDates.length > 0) {
            const batch = writeBatch(db);
            for (const dateId of guestDates) {
              const log = initialCloudState.logsByDate[dateId];
              if (!log) continue;
              const dayRef = doc(db, 'users', uid, 'dayLogs', dateId);
              batch.set(dayRef, buildDayLogPayload(uid, log));
              knownCloudDatesRef.current.add(dateId);
            }
            try {
              await batch.commit();
            } catch (err) {
              handleFirestoreError(err, OperationType.WRITE, `users/${uid}/dayLogs`);
            }
          }

          if (!active || authSessionSeqRef.current !== sessionSeq) return;
          cloudHydratedRef.current = true;
          setCloudReady(true);
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        }
      } catch (err) {
        if (!active || authSessionSeqRef.current !== sessionSeq) return;
        setSyncStatus('error');
        setAuthError(formatFirestoreErrorMessage(err));
      }
    });

    return () => {
      active = false;
      unsubAuth();
    };
  }, [fetchAllCloudDayLogs, flushCloudSync]);

  // Real-time cross-device onSnapshot listeners (strictly guarded against pending echoes & dirty local drafts)
  const uid = authUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !cloudReady) return;

    const userRef = doc(db, 'users', uid);
    const unsubUser = onSnapshot(
      userRef,
      (snapshot) => {
        if (!cloudHydratedRef.current) return;
        if (snapshot.metadata.hasPendingWrites || accountDirtyRef.current) return;
        if (!snapshot.exists()) return;
        const data = snapshot.data();

        setState((prev) => ({
          ...prev,
          profile: sanitizeProfileForFirestore({
            ...DEFAULT_PROFILE,
            ...(data.profile || {}),
          }),
          activeCharacterId: data.activeCharacterId || prev.activeCharacterId,
          characterXpMap: data.characterXpMap || prev.characterXpMap,
          coins: typeof data.coins === 'number' ? data.coins : prev.coins,
          unlockedCosmetics: Array.isArray(data.unlockedCosmetics)
            ? data.unlockedCosmetics
            : prev.unlockedCosmetics,
          equippedCosmetics: data.equippedCosmetics || prev.equippedCosmetics,
          showCosmetics:
            typeof data.showCosmetics === 'boolean' ? data.showCosmetics : prev.showCosmetics,
          bonusStreakDays:
            typeof data.bonusStreakDays === 'number'
              ? data.bonusStreakDays
              : prev.bonusStreakDays,
        }));
        setLastSyncedAt(Date.now());
      },
      (error) => {
        if (authUserRef.current?.uid !== uid) return;
        setSyncStatus('error');
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        } catch (err) {
          setAuthError(formatFirestoreErrorMessage(err));
        }
      }
    );

    const dayRef = doc(db, 'users', uid, 'dayLogs', selectedDate);
    const unsubDay = onSnapshot(
      dayRef,
      (snapshot) => {
        if (!cloudHydratedRef.current) return;
        if (snapshot.metadata.hasPendingWrites || dirtyDatesRef.current.has(selectedDate)) return;
        if (!snapshot.exists()) return;
        knownCloudDatesRef.current.add(selectedDate);
        const docData = snapshot.data() as DayLog;
        setState((prev) => ({
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [selectedDate]: {
              date: selectedDate,
              entries: Array.isArray(docData.entries) ? docData.entries : [],
              waterMl: Number(docData.waterMl) || 0,
              steps: Number(docData.steps) || 0,
              xpEarnedToday: Number(docData.xpEarnedToday) || 0,
              mealsRewarded: Array.isArray(docData.mealsRewarded) ? docData.mealsRewarded : [],
              bonusGoalsRewarded: Array.isArray(docData.bonusGoalsRewarded)
                ? docData.bonusGoalsRewarded
                : [],
              coinsAwarded: Number(docData.coinsAwarded) || 0,
            },
          },
        }));
      },
      (error) => {
        if (authUserRef.current?.uid !== uid) return;
        setSyncStatus('error');
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}/dayLogs/${selectedDate}`);
        } catch (err) {
          setAuthError(formatFirestoreErrorMessage(err));
        }
      }
    );

    return () => {
      unsubUser();
      unsubDay();
    };
  }, [authReady, uid, cloudReady, selectedDate]);

  const loginWithGoogle = useCallback(async (): Promise<boolean> => {
    if (loggingIn) return false;
    setAuthError(null);
    setLoggingIn(true);
    try {
      const user = await signInWithGoogle();
      return Boolean(user);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return false;
      }

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // If popup failed/closed on Vercel or iOS Home Screen PWA, explain why instead of failing silently
        if (isIOSDevice() && isStandalonePWA() && !isSameOriginAuthDomain()) {
          setAuthError(
            `iPhone Home Screen apps block cross-site sign-in popups, and "${host}" must be authorized in Firebase Authentication. Open ${host} in Safari to sign in, or set VITE_FIREBASE_AUTH_DOMAIN=${host} on Vercel.`
          );
        } else if (!host.endsWith('.run.app') && host !== 'localhost') {
          setAuthError(
            `Sign-in did not complete. Make sure "${host}" is added in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        }
        return false;
      }

      if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Please allow popups for VitaChow and try again.');
        return false;
      }
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      return false;
    } finally {
      setLoggingIn(false);
    }
  }, [loggingIn]);

  const logout = useCallback(async () => {
    setAuthError(null);
    await flushCloudSync();
    await signOutUser();
  }, [flushCloudSync]);

  const targets = useMemo(
    () => calculateDailyNutritionTargets(state.profile),
    [state.profile]
  );

  const streakDays = useMemo(
    () => computeStreakDays(state.logsByDate, state.bonusStreakDays),
    [state.logsByDate, state.bonusStreakDays]
  );

  const currentDayLog: DayLog = useMemo(
    () => state.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate),
    [state.logsByDate, selectedDate]
  );

  const dayTotals = useMemo(() => {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let fiber = 0;
    let sugar = 0;
    const micros: Micronutrients = emptyMicronutrients();

    for (const entry of currentDayLog.entries) {
      const m = entry.servings || 1;
      calories += entry.calories * m;
      protein += entry.protein * m;
      carbs += entry.carbs * m;
      fat += entry.fat * m;
      fiber += entry.fiber * m;
      sugar += entry.sugar * m;
      (Object.keys(micros) as Array<keyof Micronutrients>).forEach((k) => {
        micros[k] += (entry.micros?.[k] || 0) * m;
      });
    }

    return {
      calories: Math.round(calories),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      fiber: Math.round(fiber * 10) / 10,
      sugar: Math.round(sugar * 10) / 10,
      micros,
    };
  }, [currentDayLog.entries]);

  // Fetch daily rotating shop from backend rewards service
  useEffect(() => {
    const todayStr = getTodayDateStr();
    fetch(`/api/rewards/shop?date=${encodeURIComponent(todayStr)}&streak=${streakDays}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyShopState | null) => {
        if (data && Array.isArray(data.items)) {
          setDailyShop(data);
        }
      })
      .catch(() => {});
  }, [streakDays]);

  const syncRewardsWithBackend = useCallback(
    async (
      todayLog: DayLog,
      nextStreak: number,
      profile: UserProfile,
      unlocked: string[]
    ) => {
      const todayStr = getTodayDateStr();
      const hasLoggedToday =
        todayLog.entries.length > 0 || todayLog.waterMl > 0 || todayLog.steps > 0;
      if (!hasLoggedToday) return;

      const completionPieces = [
        todayLog.mealsRewarded.length / 4,
        Math.min(1, todayLog.waterMl / Math.max(1, targets.waterGoalMl)),
        Math.min(1, todayLog.steps / Math.max(1, profile.stepGoal || 8000)),
      ];
      const completionRatio =
        completionPieces.reduce((a, b) => a + b, 0) / completionPieces.length;

      try {
        const resp = await fetch('/api/rewards/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dateStr: todayStr,
            streakDays: nextStreak,
            completionRatio,
            birthdayMonth: profile.birthdayMonth,
            birthdayDay: profile.birthdayDay,
            unlockedIds: unlocked,
          }),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          dailyCoins: number;
          activeHolidays: HolidayEvent[];
          newlyUnlocked: CosmeticItem[];
        };

        setActiveHolidays(data.activeHolidays || []);

        setState((prev) => {
          const log = prev.logsByDate[todayStr] ?? createEmptyDayLog(todayStr);
          const targetCoins = Math.max(log.coinsAwarded, data.dailyCoins);
          const coinDelta = Math.max(0, targetCoins - log.coinsAwarded);
          const newUnlockIds = (data.newlyUnlocked || []).map((c) => c.id);
          const mergedUnlocked = Array.from(
            new Set([...prev.unlockedCosmetics, ...newUnlockIds])
          );

          if (data.newlyUnlocked?.length) {
            setRecentUnlockBanner(data.newlyUnlocked[0]);
          }

          if (coinDelta === 0 && newUnlockIds.length === 0) return prev;

          accountDirtyRef.current = true;
          dirtyDatesRef.current.add(todayStr);
          scheduleCloudFlush(900);

          return {
            ...prev,
            coins: prev.coins + coinDelta,
            unlockedCosmetics: mergedUnlocked,
            logsByDate: {
              ...prev.logsByDate,
              [todayStr]: {
                ...log,
                coinsAwarded: targetCoins,
              },
            },
          };
        });
      } catch {
        // silent fallback
      }
    },
    [targets.waterGoalMl, scheduleCloudFlush]
  );

  const holidayCheckKeyRef = useRef<string>('');

  // Check active holidays on mount / birthday edit (guarded so it never loops on state updates)
  useEffect(() => {
    const todayStr = getTodayDateStr();
    const checkKey = `${todayStr}:${state.profile.birthdayMonth}:${state.profile.birthdayDay}:${streakDays}:${authUser?.uid ?? 'guest'}`;
    if (holidayCheckKeyRef.current === checkKey) return;
    holidayCheckKeyRef.current = checkKey;

    fetch('/api/rewards/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateStr: todayStr,
        streakDays,
        completionRatio: 0,
        birthdayMonth: state.profile.birthdayMonth,
        birthdayDay: state.profile.birthdayDay,
        unlockedIds: latestStateRef.current.unlockedCosmetics,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setActiveHolidays(data.activeHolidays || []);
        if (Array.isArray(data.newlyUnlocked) && data.newlyUnlocked.length > 0) {
          setState((prev) => {
            const added = (data.newlyUnlocked as CosmeticItem[]).map((c) => c.id);
            const merged = Array.from(new Set([...prev.unlockedCosmetics, ...added]));
            if (merged.length === prev.unlockedCosmetics.length) return prev;
            accountDirtyRef.current = true;
            scheduleCloudFlush(1000);
            return { ...prev, unlockedCosmetics: merged };
          });
        }
      })
      .catch(() => {});
  }, [
    state.profile.birthdayMonth,
    state.profile.birthdayDay,
    streakDays,
    authUser?.uid,
    scheduleCloudFlush,
  ]);

  const awardXpAndSync = useCallback(
    (
      updatedLog: DayLog,
      undoDraft?: Omit<UndoRecord, 'date' | 'charId' | 'xpDelta' | 'addedMeals' | 'addedBonusGoals'>
    ) => {
      const prev = latestStateRef.current;
      const charId = prev.activeCharacterId;
      const currentXp = prev.characterXpMap[charId] || 0;
      let xpGain = 0;

      const mealsRewarded = [...updatedLog.mealsRewarded];
      const bonusGoalsRewarded = [...updatedLog.bonusGoalsRewarded];
      const addedMeals: MealType[] = [];
      const addedBonusGoals: ('water' | 'steps' | 'calories')[] = [];

      const mealTypesPresent = new Set(updatedLog.entries.map((e) => e.meal));
      (['breakfast', 'lunch', 'dinner', 'snacks'] as MealType[]).forEach((m) => {
        if (mealTypesPresent.has(m) && !mealsRewarded.includes(m)) {
          mealsRewarded.push(m);
          addedMeals.push(m);
          xpGain += 25;
        }
      });

      if (
        updatedLog.waterMl >= targets.waterGoalMl &&
        !bonusGoalsRewarded.includes('water')
      ) {
        bonusGoalsRewarded.push('water');
        addedBonusGoals.push('water');
        xpGain += 25;
      }

      if (
        updatedLog.steps >= (prev.profile.stepGoal || 8000) &&
        !bonusGoalsRewarded.includes('steps')
      ) {
        bonusGoalsRewarded.push('steps');
        addedBonusGoals.push('steps');
        xpGain += 35;
      }

      const dayCals = updatedLog.entries.reduce(
        (sum, e) => sum + e.calories * (e.servings || 1),
        0
      );
      if (
        dayCals >= targets.targetCalories * 0.85 &&
        dayCals <= targets.targetCalories * 1.15 &&
        !bonusGoalsRewarded.includes('calories')
      ) {
        bonusGoalsRewarded.push('calories');
        addedBonusGoals.push('calories');
        xpGain += 40;
      }

      const remainingDailyCap = Math.max(0, 200 - updatedLog.xpEarnedToday);
      const appliedXp = Math.min(xpGain, remainingDailyCap);

      if (undoDraft) {
        const stack = undoStacksRef.current[undoDraft.kind];
        stack.push({
          ...undoDraft,
          date: updatedLog.date,
          charId,
          xpDelta: appliedXp,
          addedMeals,
          addedBonusGoals,
        });
        if (stack.length > 15) stack.shift();
        setUndoVersion((v) => v + 1);
      }

      const nextLog: DayLog = {
        ...updatedLog,
        mealsRewarded,
        bonusGoalsRewarded,
        xpEarnedToday: updatedLog.xpEarnedToday + appliedXp,
      };

      const nextLogsByDate = {
        ...prev.logsByDate,
        [updatedLog.date]: nextLog,
      };
      const nextStreak = computeStreakDays(nextLogsByDate, prev.bonusStreakDays);

      setState((curr) => ({
        ...curr,
        logsByDate: {
          ...curr.logsByDate,
          [updatedLog.date]: nextLog,
        },
        characterXpMap: {
          ...curr.characterXpMap,
          [charId]: Math.min(MAX_CHARACTER_XP, currentXp + appliedXp),
        },
      }));

      if (appliedXp > 0) accountDirtyRef.current = true;
      dirtyDatesRef.current.add(updatedLog.date);
      scheduleCloudFlush(850);

      if (updatedLog.date === getTodayDateStr()) {
        syncRewardsWithBackend(nextLog, nextStreak, prev.profile, prev.unlockedCosmetics);
      }
    },
    [targets.waterGoalMl, targets.targetCalories, syncRewardsWithBackend, scheduleCloudFlush]
  );

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      accountDirtyRef.current = true;
      scheduleCloudFlush(1000);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    [scheduleCloudFlush]
  );

  const addFoodEntry = useCallback(
    (entry: Omit<FoodEntry, 'id' | 'loggedAt'>) => {
      const fullEntry: FoodEntry = {
        ...entry,
        id: `food_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        loggedAt: new Date().toISOString(),
      };
      const baseLog =
        latestStateRef.current.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
      const updatedLog: DayLog = {
        ...baseLog,
        entries: [...baseLog.entries, fullEntry],
      };
      awardXpAndSync(updatedLog, {
        kind: 'food',
        label: `Added ${entry.name}`,
        meal: entry.meal,
        prevEntries: baseLog.entries,
      });
    },
    [selectedDate, awardXpAndSync]
  );

  const removeFoodEntry = useCallback(
    (entryId: string) => {
      const baseLog = latestStateRef.current.logsByDate[selectedDate];
      if (!baseLog) return;
      const targetEntry = baseLog.entries.find((e) => e.id === entryId);
      if (!targetEntry) return;

      const stack = undoStacksRef.current.food;
      stack.push({
        kind: 'food',
        date: selectedDate,
        label: `Removed ${targetEntry.name}`,
        meal: targetEntry.meal,
        prevEntries: baseLog.entries,
        charId: latestStateRef.current.activeCharacterId,
        xpDelta: 0,
        addedMeals: [],
        addedBonusGoals: [],
      });
      if (stack.length > 15) stack.shift();
      setUndoVersion((v) => v + 1);

      dirtyDatesRef.current.add(selectedDate);
      scheduleCloudFlush(850);
      setState((prev) => {
        const currLog = prev.logsByDate[selectedDate];
        if (!currLog) return prev;
        return {
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [selectedDate]: {
              ...currLog,
              entries: currLog.entries.filter((e) => e.id !== entryId),
            },
          },
        };
      });
    },
    [selectedDate, scheduleCloudFlush]
  );

  const updateFoodServings = useCallback(
    (entryId: string, servings: number) => {
      const safeServings = Math.max(0.1, Math.min(20, servings));
      dirtyDatesRef.current.add(selectedDate);
      scheduleCloudFlush(900);
      setState((prev) => {
        const baseLog = prev.logsByDate[selectedDate];
        if (!baseLog) return prev;
        return {
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [selectedDate]: {
              ...baseLog,
              entries: baseLog.entries.map((e) =>
                e.id === entryId ? { ...e, servings: safeServings } : e
              ),
            },
          },
        };
      });
    },
    [selectedDate, scheduleCloudFlush]
  );

  const addWaterMl = useCallback(
    (deltaMl: number) => {
      const baseLog =
        latestStateRef.current.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
      const nextWaterMl = Math.max(0, Math.round(baseLog.waterMl + deltaMl));
      if (nextWaterMl === baseLog.waterMl) return;
      const diff = nextWaterMl - baseLog.waterMl;
      const updatedLog: DayLog = {
        ...baseLog,
        waterMl: nextWaterMl,
      };
      awardXpAndSync(updatedLog, {
        kind: 'water',
        label: diff > 0 ? `+${diff} ml` : `${diff} ml`,
        prevWaterMl: baseLog.waterMl,
      });
    },
    [selectedDate, awardXpAndSync]
  );

  const setWaterMl = useCallback(
    (exactMl: number) => {
      const baseLog =
        latestStateRef.current.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
      const nextWaterMl = Math.max(0, Math.round(exactMl));
      if (nextWaterMl === baseLog.waterMl) return;
      const updatedLog: DayLog = {
        ...baseLog,
        waterMl: nextWaterMl,
      };
      awardXpAndSync(updatedLog, {
        kind: 'water',
        label: `Set to ${nextWaterMl} ml`,
        prevWaterMl: baseLog.waterMl,
      });
    },
    [selectedDate, awardXpAndSync]
  );

  const addSteps = useCallback(
    (deltaSteps: number, recordUndo = true) => {
      const baseLog =
        latestStateRef.current.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
      const nextSteps = Math.max(0, Math.round(baseLog.steps + deltaSteps));
      if (nextSteps === baseLog.steps) return;

      if (recordUndo) {
        const diff = nextSteps - baseLog.steps;
        awardXpAndSync(
          { ...baseLog, steps: nextSteps },
          {
            kind: 'steps',
            label: diff > 0 ? `+${diff} steps` : `${diff} steps`,
            prevSteps: baseLog.steps,
          }
        );
        return;
      }

      dirtyDatesRef.current.add(selectedDate);
      scheduleCloudFlush(1500);
      setState((prev) => {
        const currLog = prev.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
        const updatedSteps = Math.max(0, Math.round(currLog.steps + deltaSteps));
        const nextLog: DayLog = { ...currLog, steps: updatedSteps };

        const charId = prev.activeCharacterId;
        const currentXp = prev.characterXpMap[charId] || 0;
        const bonusGoalsRewarded = [...nextLog.bonusGoalsRewarded];
        let appliedXp = 0;
        if (updatedSteps >= (prev.profile.stepGoal || 8000) && !bonusGoalsRewarded.includes('steps')) {
          const capLeft = Math.max(0, 200 - nextLog.xpEarnedToday);
          appliedXp = Math.min(35, capLeft);
          bonusGoalsRewarded.push('steps');
          accountDirtyRef.current = true;
        }

        return {
          ...prev,
          characterXpMap: {
            ...prev.characterXpMap,
            [charId]: Math.min(MAX_CHARACTER_XP, currentXp + appliedXp),
          },
          logsByDate: {
            ...prev.logsByDate,
            [selectedDate]: {
              ...nextLog,
              bonusGoalsRewarded,
              xpEarnedToday: nextLog.xpEarnedToday + appliedXp,
            },
          },
        };
      });
    },
    [selectedDate, awardXpAndSync, scheduleCloudFlush]
  );

  const setExactSteps = useCallback(
    (exactSteps: number) => {
      const baseLog =
        latestStateRef.current.logsByDate[selectedDate] ?? createEmptyDayLog(selectedDate);
      const nextSteps = Math.max(0, Math.round(exactSteps));
      if (nextSteps === baseLog.steps) return;
      awardXpAndSync(
        { ...baseLog, steps: nextSteps },
        {
          kind: 'steps',
          label: `Set to ${nextSteps} steps`,
          prevSteps: baseLog.steps,
        }
      );
    },
    [selectedDate, awardXpAndSync]
  );

  const undoAction = useCallback(
    (kind: UndoActionKind) => {
      const stack = undoStacksRef.current[kind];
      let idx = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].date === selectedDate) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return;

      const [record] = stack.splice(idx, 1);
      setUndoVersion((v) => v + 1);

      dirtyDatesRef.current.add(record.date);
      if (record.xpDelta > 0) accountDirtyRef.current = true;
      scheduleCloudFlush(850);

      setState((curr) => {
        const currLog = curr.logsByDate[record.date] ?? createEmptyDayLog(record.date);
        const restoredLog: DayLog = {
          ...currLog,
          waterMl:
            record.kind === 'water' && typeof record.prevWaterMl === 'number'
              ? record.prevWaterMl
              : currLog.waterMl,
          steps:
            record.kind === 'steps' && typeof record.prevSteps === 'number'
              ? record.prevSteps
              : currLog.steps,
          entries:
            record.kind === 'food' && Array.isArray(record.prevEntries)
              ? record.prevEntries
              : currLog.entries,
          mealsRewarded:
            record.addedMeals.length > 0
              ? currLog.mealsRewarded.filter((m) => !record.addedMeals.includes(m))
              : currLog.mealsRewarded,
          bonusGoalsRewarded:
            record.addedBonusGoals.length > 0
              ? currLog.bonusGoalsRewarded.filter(
                  (g) => !(record.addedBonusGoals as string[]).includes(g)
                )
              : currLog.bonusGoalsRewarded,
          xpEarnedToday: Math.max(0, currLog.xpEarnedToday - record.xpDelta),
        };

        const nextCharacterXpMap =
          record.xpDelta > 0
            ? {
                ...curr.characterXpMap,
                [record.charId]: Math.max(
                  0,
                  (curr.characterXpMap[record.charId] || 0) - record.xpDelta
                ),
              }
            : curr.characterXpMap;

        return {
          ...curr,
          logsByDate: {
            ...curr.logsByDate,
            [record.date]: restoredLog,
          },
          characterXpMap: nextCharacterXpMap,
        };
      });
    },
    [selectedDate, scheduleCloudFlush]
  );

  const undoByKind = useMemo(() => {
    const getLatestForDate = (kind: UndoActionKind): UndoActionSummary | null => {
      const stack = undoStacksRef.current[kind];
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].date === selectedDate) {
          return {
            kind,
            label: stack[i].label,
            meal: stack[i].meal,
          };
        }
      }
      return null;
    };
    return {
      water: getLatestForDate('water'),
      steps: getLatestForDate('steps'),
      food: getLatestForDate('food'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, undoVersion]);

  const selectCharacter = useCallback(
    (characterId: string) => {
      accountDirtyRef.current = true;
      scheduleCloudFlush(800);
      setState((prev) => ({ ...prev, activeCharacterId: characterId }));
    },
    [scheduleCloudFlush]
  );

  const toggleShowCosmetics = useCallback(() => {
    accountDirtyRef.current = true;
    scheduleCloudFlush(800);
    setState((prev) => ({ ...prev, showCosmetics: !prev.showCosmetics }));
  }, [scheduleCloudFlush]);

  const purchaseCosmetic = useCallback(
    (item: CosmeticItem): boolean => {
      let success = false;
      setState((prev) => {
        if (prev.unlockedCosmetics.includes(item.id)) return prev;
        if (prev.coins < item.priceCoins) return prev;
        success = true;
        accountDirtyRef.current = true;
        scheduleCloudFlush(600);
        return {
          ...prev,
          coins: prev.coins - item.priceCoins,
          unlockedCosmetics: [...prev.unlockedCosmetics, item.id],
          equippedCosmetics: {
            ...prev.equippedCosmetics,
            [item.slot]: item.id,
          },
        };
      });
      return success;
    },
    [scheduleCloudFlush]
  );

  const toggleEquipCosmetic = useCallback(
    (item: CosmeticItem) => {
      accountDirtyRef.current = true;
      scheduleCloudFlush(800);
      setState((prev) => {
        if (!prev.unlockedCosmetics.includes(item.id)) return prev;
        const isEquipped = prev.equippedCosmetics[item.slot] === item.id;
        const nextEquipped = { ...prev.equippedCosmetics };
        if (isEquipped) {
          delete nextEquipped[item.slot];
        } else {
          nextEquipped[item.slot] = item.id;
        }
        return {
          ...prev,
          equippedCosmetics: nextEquipped,
        };
      });
    },
    [scheduleCloudFlush]
  );

  const equippedCosmeticItems = useMemo(() => {
    const ids = Object.values(state.equippedCosmetics).filter((x): x is string => Boolean(x));
    return ids
      .map((id) => COSMETICS_CATALOG.find((c) => c.id === id))
      .filter((c): c is CosmeticItem => Boolean(c));
  }, [state.equippedCosmetics]);

  const rollMysteryGear = useCallback(async (): Promise<MysteryRollOutcome | null> => {
    const rollCost = 20;
    const snap = latestStateRef.current;
    if (snap.coins < rollCost) return null;

    try {
      const resp = await fetch('/api/rewards/roll-gear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlockedIds: snap.unlockedCosmetics }),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as MysteryRollOutcome;
      if (!data?.item) return null;

      setState((prev) => {
        if (prev.coins < rollCost) return prev;
        const alreadyOwned = prev.unlockedCosmetics.includes(data.item.id);
        const refund = alreadyOwned ? Math.max(10, data.refundCoins || 10) : 0;
        const nextUnlocked = alreadyOwned
          ? prev.unlockedCosmetics
          : [...prev.unlockedCosmetics, data.item.id];
        accountDirtyRef.current = true;
        scheduleCloudFlush(600);
        return {
          ...prev,
          coins: prev.coins - rollCost + refund,
          unlockedCosmetics: nextUnlocked,
          equippedCosmetics: alreadyOwned
            ? prev.equippedCosmetics
            : {
                ...prev.equippedCosmetics,
                [data.item.slot]: data.item.id,
              },
        };
      });

      return data;
    } catch {
      return null;
    }
  }, [scheduleCloudFlush]);

  const exportBackup = useCallback((): string => {
    return JSON.stringify(
      {
        version: 1,
        app: 'VitaChow',
        exportedAt: new Date().toISOString(),
        state: latestStateRef.current,
      },
      null,
      2
    );
  }, []);

  const importBackup = useCallback(
    async (rawJson: string): Promise<{ ok: boolean; error?: string; restoredDays?: number }> => {
      try {
        const parsed = JSON.parse(rawJson) as {
          state?: Partial<PersistedVitaChowState>;
        } & Partial<PersistedVitaChowState>;
        const candidate = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed;

        if (!candidate || typeof candidate !== 'object' || (!candidate.profile && !candidate.logsByDate)) {
          return { ok: false, error: 'Invalid VitaChow backup file.' };
        }

        const validCharIds = new Set(ALL_CHARACTERS.map((c) => c.id));
        const activeCharacterId =
          typeof candidate.activeCharacterId === 'string' && validCharIds.has(candidate.activeCharacterId)
            ? candidate.activeCharacterId
            : ALL_CHARACTERS[34].id;

        const cleanXpMap: Record<string, number> = {};
        if (candidate.characterXpMap && typeof candidate.characterXpMap === 'object') {
          for (const [k, v] of Object.entries(candidate.characterXpMap).slice(0, 60)) {
            if (typeof k === 'string' && k.length > 0 && k.length <= 64) {
              cleanXpMap[k] = Math.max(0, Math.min(MAX_CHARACTER_XP, Math.floor(Number(v) || 0)));
            }
          }
        }

        const cleanUnlocked = Array.isArray(candidate.unlockedCosmetics)
          ? candidate.unlockedCosmetics
              .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64)
              .slice(0, 100)
          : [];

        const cleanEquipped: Partial<Record<CosmeticSlot, string>> = {};
        if (candidate.equippedCosmetics && typeof candidate.equippedCosmetics === 'object') {
          for (const slot of ['head', 'shoulders', 'eyewear', 'aura'] as CosmeticSlot[]) {
            const val = candidate.equippedCosmetics[slot];
            if (typeof val === 'string' && val.length > 0 && val.length <= 64) {
              cleanEquipped[slot] = val;
            }
          }
        }

        const cleanLogs: Record<string, DayLog> = {};
        const restoredDateIds: string[] = [];
        if (candidate.logsByDate && typeof candidate.logsByDate === 'object') {
          for (const [dateId, rawLog] of Object.entries(candidate.logsByDate)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dateId) || !rawLog || typeof rawLog !== 'object') continue;
            const logObj = rawLog as Partial<DayLog>;
            cleanLogs[dateId] = {
              date: dateId,
              entries: Array.isArray(logObj.entries) ? logObj.entries.slice(0, 80) : [],
              waterMl: Math.max(0, Math.min(25000, Number(logObj.waterMl) || 0)),
              steps: Math.max(0, Math.min(200000, Math.floor(Number(logObj.steps) || 0))),
              xpEarnedToday: Math.max(0, Math.min(200, Math.floor(Number(logObj.xpEarnedToday) || 0))),
              mealsRewarded: Array.isArray(logObj.mealsRewarded) ? logObj.mealsRewarded.slice(0, 4) : [],
              bonusGoalsRewarded: Array.isArray(logObj.bonusGoalsRewarded)
                ? logObj.bonusGoalsRewarded.slice(0, 4)
                : [],
              coinsAwarded: Math.max(0, Math.min(20, Math.floor(Number(logObj.coinsAwarded) || 0))),
            };
            restoredDateIds.push(dateId);
          }
        }

        const restoredState: PersistedVitaChowState = {
          profile: sanitizeProfileForFirestore({
            ...DEFAULT_PROFILE,
            ...(candidate.profile || {}),
          }),
          logsByDate: cleanLogs,
          activeCharacterId,
          characterXpMap: cleanXpMap,
          coins: Math.max(0, Math.min(1000000, Math.floor(Number(candidate.coins) || 0))),
          unlockedCosmetics: cleanUnlocked,
          equippedCosmetics: cleanEquipped,
          showCosmetics: typeof candidate.showCosmetics === 'boolean' ? candidate.showCosmetics : true,
          bonusStreakDays: Math.max(0, Math.min(5000, Math.floor(Number(candidate.bonusStreakDays) || 0))),
        };

        setState(restoredState);
        undoStacksRef.current = { water: [], steps: [], food: [] };
        setUndoVersion((v) => v + 1);

        if (authUserRef.current?.emailVerified && cloudHydratedRef.current) {
          accountDirtyRef.current = true;
          for (const d of restoredDateIds) {
            dirtyDatesRef.current.add(d);
          }
          await flushCloudSync();
        }

        return { ok: true, restoredDays: restoredDateIds.length };
      } catch {
        return { ok: false, error: 'Could not parse backup file. Make sure it is a valid VitaChow .json backup.' };
      }
    },
    [flushCloudSync]
  );

  return {
    state,
    selectedDate,
    setSelectedDate,
    targets,
    streakDays,
    currentDayLog,
    dayTotals,
    dailyShop,
    activeHolidays,
    recentUnlockBanner,
    dismissUnlockBanner: () => setRecentUnlockBanner(null),
    updateProfile,
    addFoodEntry,
    removeFoodEntry,
    updateFoodServings,
    addWaterMl,
    setWaterMl,
    addSteps,
    setExactSteps,
    undoByKind,
    undoAction,
    selectCharacter,
    toggleShowCosmetics,
    purchaseCosmetic,
    toggleEquipCosmetic,
    rollMysteryGear,
    equippedCosmeticItems,
    // Auth & Cloud Sync API
    authUser,
    authReady,
    loggingIn,
    authError,
    syncStatus,
    lastSyncedAt,
    loginWithGoogle,
    logout,
    syncNow,
    exportBackup,
    importBackup,
  };
}
