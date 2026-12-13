import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Cloud,
  ScanLine,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { MealType } from './types/nutrition';
import { getCharacterById, getCharacterLevelProgress } from './data/charactersSpec';
import { getCleanLogoDataUrl } from './utils/spriteRenderer';
import { useVitaChowState } from './hooks/useVitaChowState';
import { useStepCounter } from './hooks/useStepCounter';
import { DailyLogView } from './components/DailyLogView';
import { CharacterProfileView } from './components/CharacterProfileView';
import { FoodScannerView } from './components/FoodScannerView';
import { StatsView } from './components/StatsView';
import { CosmeticThumb } from './components/CosmeticThumb';
import { AccountModal } from './components/AccountModal';

type NavTab = 'daily' | 'character' | 'scanner' | 'stats';

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: typeof BookOpen }[] = [
  { id: 'daily', label: 'Daily Log', mobileLabel: 'Daily Log', icon: BookOpen },
  { id: 'character', label: 'Character Profile', mobileLabel: 'Character', icon: User },
  { id: 'scanner', label: 'Food Scanner', mobileLabel: 'Scanner', icon: ScanLine },
  { id: 'stats', label: 'Stats', mobileLabel: 'Stats', icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('daily');
  const [scannerMeal, setScannerMeal] = useState<MealType>('breakfast');
  const [logoSrc, setLogoSrc] = useState<string>('/assets/logo.png');
  const [accountOpen, setAccountOpen] = useState(false);

  const {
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
    dismissUnlockBanner,
    updateProfile,
    addFoodEntry,
    removeFoodEntry,
    updateFoodServings,
    addWaterMl,
    setWaterMl,
    addSteps,
    undoByKind,
    undoAction,
    selectCharacter,
    toggleShowCosmetics,
    purchaseCosmetic,
    toggleEquipCosmetic,
    rollMysteryGear,
    equippedCosmeticItems,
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
  } = useVitaChowState();

  const {
    sensor: stepSensor,
    startTracking: rawStartStepTracking,
    stopTracking: rawStopStepTracking,
    setSensitivity: setStepSensitivity,
    toggleWakeLock: toggleStepWakeLock,
  } = useStepCounter((delta) => {
    if (authUser) addSteps(delta, false);
  });

  const userPausedStepsRef = useRef(false);

  const handleStartStepTracking = useCallback(async () => {
    if (!authUser) {
      setAccountOpen(true);
      return false;
    }
    userPausedStepsRef.current = false;
    return rawStartStepTracking();
  }, [authUser, rawStartStepTracking]);

  const handleStopStepTracking = useCallback(() => {
    userPausedStepsRef.current = true;
    rawStopStepTracking();
  }, [rawStopStepTracking]);

  const handleLoginWithGoogle = useCallback(async () => {
    userPausedStepsRef.current = false;
    return loginWithGoogle();
  }, [loginWithGoogle]);

  const handleSyncNow = useCallback(async () => {
    if (!authUser) return;
    userPausedStepsRef.current = false;
    // Trigger inside direct user tap so iOS motion permission can prompt seamlessly
    if (stepSensor.supported && !stepSensor.tracking && stepSensor.permissionState !== 'denied') {
      void rawStartStepTracking();
    }
    await syncNow();
  }, [authUser, rawStartStepTracking, stepSensor.permissionState, stepSensor.supported, stepSensor.tracking, syncNow]);

  // Stop tracking and reset manual pause flag when signed out so only logged-in users track steps
  useEffect(() => {
    if (authReady && !authUser) {
      userPausedStepsRef.current = false;
      rawStopStepTracking();
    }
  }, [authReady, authUser, rawStopStepTracking]);

  // Automatically turn on the step tracker whenever the user is logged in and synced
  useEffect(() => {
    if (!authReady || !authUser || syncStatus !== 'synced') return;
    if (userPausedStepsRef.current) return;
    if (!stepSensor.supported || stepSensor.tracking || stepSensor.permissionState === 'denied') return;
    if (stepSensor.awaitingTap) return;

    void rawStartStepTracking();
  }, [
    authReady,
    authUser,
    syncStatus,
    stepSensor.supported,
    stepSensor.tracking,
    stepSensor.permissionState,
    stepSensor.awaitingTap,
    rawStartStepTracking,
  ]);

  // On iOS Safari, if auto-start needs a user gesture, unlock on the very next tap anywhere
  useEffect(() => {
    if (!authReady || !authUser || syncStatus !== 'synced') return;
    if (userPausedStepsRef.current || !stepSensor.awaitingTap || stepSensor.tracking) return;

    const onFirstTap = () => {
      if (!userPausedStepsRef.current) {
        void rawStartStepTracking();
      }
    };
    window.addEventListener('click', onFirstTap, { capture: true, once: true });
    return () => {
      window.removeEventListener('click', onFirstTap, { capture: true });
    };
  }, [
    authReady,
    authUser,
    syncStatus,
    stepSensor.awaitingTap,
    stepSensor.tracking,
    rawStartStepTracking,
  ]);

  useEffect(() => {
    getCleanLogoDataUrl().then((cleanUrl) => {
      if (cleanUrl) setLogoSrc(cleanUrl);
    });
  }, []);

  const activeCharacter = getCharacterById(state.activeCharacterId);
  const activeCharacterXp = state.characterXpMap[activeCharacter.id] || 0;
  const activeLevelInfo = getCharacterLevelProgress(activeCharacterXp);
  const totalCharacterXp = Object.values(state.characterXpMap).reduce(
    (sum, xp) => sum + (Number(xp) || 0),
    0
  );
  const backedUpDaysCount = Object.keys(state.logsByDate).length;

  const openScannerForMeal = (meal: MealType) => {
    setScannerMeal(meal);
    setActiveTab('scanner');
  };

  return (
    <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col relative">
      {/* Subtle ambient colorful background glow gradients */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
      </div>

      {/* Top Bar Contract: Brand — Nav Links — Primary Action */}
      <header className="sticky top-0 z-30 pt-[max(env(safe-area-inset-top,0px),8px)] bg-[#09090b]/95 backdrop-blur-xl border-b border-zinc-800/80 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Logo + Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus:outline-none group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-500/20 via-cyan-500/20 to-indigo-500/20 border border-emerald-500/30 flex items-center justify-center p-0.5 overflow-hidden group-hover:border-emerald-400 transition-colors shadow-sm">
              <img
                src={logoSrc}
                alt="VitaChow"
                onError={() => setLogoSrc('/apple-touch-icon.png')}
                className="w-full h-full object-contain shrink-0"
              />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight bg-gradient-to-r from-zinc-50 via-zinc-100 to-zinc-300 bg-clip-text text-transparent">
              VitaChow
            </span>
          </button>

          {/* Zone 2: Single-line Navigation Tabs (Desktop) */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-all ${
                    isActive
                      ? 'text-emerald-300 border-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.3)]'
                      : 'text-zinc-400 border-transparent hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Account & Cloud Sync Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              {authUser ? (
                <>
                  {authUser.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt={authUser.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-full object-cover"
                    />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>
                    {syncStatus === 'syncing'
                      ? 'Syncing...'
                      : syncStatus === 'error'
                      ? 'Sync Paused'
                      : 'Synced'}
                  </span>
                </>
              ) : (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 pb-24 md:pb-8 space-y-4">
        {/* Compact In-Page Sign-In Strip when signed out */}
        {authReady && !authUser && (
          <div className="bg-[#121318] border border-zinc-800/80 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-xs text-zinc-400">
              <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Sign in with Google to back up and sync across devices</span>
            </div>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        )}
        {/* New Cosmetic Unlock Notification */}
        {recentUnlockBanner && (
          <div className="bg-[#121318] border border-emerald-500/40 rounded-2xl p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <CosmeticThumb item={recentUnlockBanner} size={42} />
              <div className="min-w-0">
                <div className="text-xs text-emerald-400 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Cosmetic Unlocked
                </div>
                <div className="text-sm font-medium text-zinc-100 truncate">
                  {recentUnlockBanner.name} — {recentUnlockBanner.description}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissUnlockBanner}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'daily' && (
          <DailyLogView
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            dayLog={currentDayLog}
            dayTotals={dayTotals}
            targets={targets}
            profile={state.profile}
            onUpdateProfile={updateProfile}
            activeCharacter={activeCharacter}
            activeCharacterXp={activeCharacterXp}
            equippedCosmetics={equippedCosmeticItems}
            showCosmetics={state.showCosmetics}
            coins={state.coins}
            streakDays={streakDays}
            onAddFoodEntry={addFoodEntry}
            onRemoveFoodEntry={removeFoodEntry}
            onUpdateFoodServings={updateFoodServings}
            onAddWaterMl={addWaterMl}
            onSetWaterMl={setWaterMl}
            undoByKind={undoByKind}
            onUndoAction={undoAction}
            onOpenScannerForMeal={openScannerForMeal}
            onOpenCharacterTab={() => setActiveTab('character')}
            isLoggedIn={Boolean(authUser)}
            onOpenAccount={() => setAccountOpen(true)}
            stepSensor={stepSensor}
            onStartStepTracking={handleStartStepTracking}
            onStopStepTracking={handleStopStepTracking}
            onSetStepSensitivity={setStepSensitivity}
            onToggleStepWakeLock={toggleStepWakeLock}
          />
        )}

        {activeTab === 'character' && (
          <CharacterProfileView
            activeCharacter={activeCharacter}
            characterXpMap={state.characterXpMap}
            coins={state.coins}
            streakDays={streakDays}
            unlockedCosmetics={state.unlockedCosmetics}
            equippedCosmetics={state.equippedCosmetics}
            showCosmetics={state.showCosmetics}
            dailyShop={dailyShop}
            activeHolidays={activeHolidays}
            onSelectCharacter={selectCharacter}
            onToggleShowCosmetics={toggleShowCosmetics}
            onPurchaseCosmetic={purchaseCosmetic}
            onToggleEquipCosmetic={toggleEquipCosmetic}
            onRollMysteryGear={rollMysteryGear}
          />
        )}

        {activeTab === 'scanner' && (
          <FoodScannerView
            defaultMeal={scannerMeal}
            onLogFood={addFoodEntry}
            onBackToDailyLog={() => setActiveTab('daily')}
          />
        )}

        {activeTab === 'stats' && (
          <StatsView
            profile={state.profile}
            targets={targets}
            dayTotals={dayTotals}
            logsByDate={state.logsByDate}
            selectedDate={selectedDate}
            onUpdateProfile={updateProfile}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#09090b]/95 backdrop-blur-md border-t border-zinc-800/80 grid grid-cols-4 min-h-16 pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile Navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                isActive ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        authUser={authUser}
        authReady={authReady}
        loggingIn={loggingIn}
        authError={authError}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        activeCharacterName={activeCharacter.name}
        activeCharacterLevel={activeLevelInfo.level}
        totalCharacterXp={totalCharacterXp}
        coins={state.coins}
        streakDays={streakDays}
        backedUpDaysCount={backedUpDaysCount}
        onLoginGoogle={handleLoginWithGoogle}
        onLogout={logout}
        onSyncNow={handleSyncNow}
        onExportBackup={exportBackup}
        onImportBackup={importBackup}
        stepTrackingActive={stepSensor.tracking}
        stepTrackingAwaitingTap={stepSensor.awaitingTap}
      />
    </div>
  );
}
