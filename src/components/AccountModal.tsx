import { useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Coins,
  Download,
  Flame,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SyncStatus } from '../hooks/useVitaChowState';
import {
  isIOSDevice,
  isSameOriginAuthDomain,
  isStandalonePWA,
} from '../firebase/firebaseClient';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  authUser: User | null;
  authReady: boolean;
  loggingIn: boolean;
  authError: string | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  activeCharacterName: string;
  activeCharacterLevel: number;
  totalCharacterXp: number;
  coins: number;
  streakDays: number;
  backedUpDaysCount: number;
  onLoginGoogle: () => Promise<boolean>;
  onLogout: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onExportBackup: () => string;
  onImportBackup: (
    rawJson: string
  ) => Promise<{ ok: boolean; error?: string; restoredDays?: number }>;
  stepTrackingActive?: boolean;
  stepTrackingAwaitingTap?: boolean;
}

export function AccountModal({
  open,
  onClose,
  authUser,
  authReady,
  loggingIn,
  authError,
  syncStatus,
  lastSyncedAt,
  activeCharacterName,
  activeCharacterLevel,
  totalCharacterXp,
  coins,
  streakDays,
  backedUpDaysCount,
  onLoginGoogle,
  onLogout,
  onSyncNow,
  onExportBackup,
  onImportBackup,
  stepTrackingActive,
  stepTrackingAwaitingTap,
}: AccountModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!open) return null;

  const statusText =
    syncStatus === 'synced'
      ? 'Cloud Synced'
      : syncStatus === 'syncing'
      ? 'Syncing changes...'
      : syncStatus === 'error'
      ? 'Sync paused — saved locally'
      : 'Local mode';

  const handleGoogleLogin = async () => {
    setBackupNotice(null);
    const ok = await onLoginGoogle();
    if (ok) {
      onClose();
    }
  };

  const handleDownloadBackup = () => {
    try {
      const json = onExportBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `vitachow-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice({
        type: 'success',
        text: `Exported backup (${backedUpDaysCount} daily log${backedUpDaysCount === 1 ? '' : 's'}).`,
      });
    } catch {
      setBackupNotice({ type: 'error', text: 'Could not download backup file.' });
    }
  };

  const handleRestoreBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupNotice(null);
    try {
      const text = await file.text();
      const result = await onImportBackup(text);
      if (result.ok) {
        setBackupNotice({
          type: 'success',
          text: authUser
            ? `Restored ${result.restoredDays ?? 0} daily log(s) and synced to your cloud account.`
            : `Restored ${result.restoredDays ?? 0} daily log(s) locally. Sign in to sync across devices.`,
        });
      } else {
        setBackupNotice({
          type: 'error',
          text: result.error || 'Could not restore backup file.',
        });
      }
    } catch {
      setBackupNotice({ type: 'error', text: 'Could not read selected backup file.' });
    }
  };

  const backupSummaryCard = (
    <div className="grid grid-cols-2 gap-2">
      <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl px-3 py-2">
        <div className="text-[11px] text-zinc-500">Character &amp; Level</div>
        <div className="text-xs font-medium text-zinc-100 truncate mt-0.5">
          {activeCharacterName} · Lv.{activeCharacterLevel}
        </div>
        <div className="text-[11px] font-mono-num text-emerald-400">
          {totalCharacterXp.toLocaleString()} total XP
        </div>
      </div>
      <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl px-3 py-2">
        <div className="text-[11px] text-zinc-500">Coins &amp; Streak</div>
        <div className="text-xs font-medium text-zinc-100 flex items-center gap-2.5 mt-0.5 font-mono-num">
          <span className="inline-flex items-center gap-1 text-amber-300">
            <Coins className="w-3 h-3" />
            {coins.toLocaleString()}
          </span>
          <span className="inline-flex items-center gap-1 text-orange-300">
            <Flame className="w-3 h-3" />
            {streakDays}d
          </span>
        </div>
        <div className="text-[11px] font-mono-num text-zinc-400">
          {backedUpDaysCount} day{backedUpDaysCount === 1 ? '' : 's'} logged
        </div>
      </div>
    </div>
  );

  const backupControls = (
    <div className="pt-2 border-t border-zinc-800/80 space-y-2">
      <div className="flex items-center justify-between text-[11px] text-zinc-400">
        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Portable Backup (.json)
        </span>
        <span>Save or restore snapshot</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" />
          Export Backup
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-sky-400" />
          Restore Backup
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleRestoreBackup}
          className="hidden"
        />
      </div>
      {backupNotice && (
        <div
          className={`text-xs rounded-xl px-3 py-2 border ${
            backupNotice.type === 'success'
              ? 'text-emerald-200 bg-emerald-500/10 border-emerald-500/30'
              : 'text-rose-300 bg-rose-500/10 border-rose-500/30'
          }`}
        >
          {backupNotice.text}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#121318] border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {syncStatus === 'error' ? (
              <CloudOff className="w-4 h-4 text-amber-400" />
            ) : (
              <Cloud className="w-4 h-4 text-emerald-400" />
            )}
            <h2 className="text-base font-semibold text-zinc-100">
              VitaChow Cloud Sync &amp; Backup
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100"
            aria-label="Close account modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!authReady ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            Checking VitaChow session...
          </div>
        ) : !authUser ? (
          <div className="space-y-4">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sign in to <span className="text-zinc-200 font-medium">VitaChow</span> with Google to
              back up and sync your character progress, level data, coin balance, cosmetics, streak,
              and daily logs across devices. Locally logged data merges automatically on sign-in.
            </p>

            {backupSummaryCard}

            {isIOSDevice() && isStandalonePWA() && !isSameOriginAuthDomain() && !authError && (
              <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 leading-relaxed">
                iPhone Home Screen apps block cross-site Google popups. Open{' '}
                <span className="font-mono text-amber-100">
                  {typeof window !== 'undefined' ? window.location.hostname : 'this site'}
                </span>{' '}
                in Safari after authorizing the domain in Firebase, or set{' '}
                <span className="font-mono text-amber-100">
                  VITE_FIREBASE_AUTH_DOMAIN=
                  {typeof window !== 'undefined' ? window.location.host : 'your-app.vercel.app'}
                </span>{' '}
                on Vercel.
              </div>
            )}

            {authError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loggingIn}
              className="w-full py-2.5 px-4 rounded-xl bg-zinc-100 hover:bg-white disabled:opacity-70 disabled:cursor-wait text-zinc-950 text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {loggingIn && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loggingIn ? 'Signing in to VitaChow...' : 'Continue with Google'}</span>
            </button>

            {backupControls}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-sm font-semibold text-emerald-300 shrink-0">
                  {(authUser.displayName || authUser.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-100 truncate">
                  {authUser.displayName || 'VitaChow Member'}
                </div>
                <div className="text-xs text-zinc-400 truncate">{authUser.email}</div>
              </div>
            </div>

            {backupSummaryCard}

            <div className="flex items-center justify-between gap-2 text-xs bg-zinc-950/60 border border-zinc-800/70 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-zinc-200">
                  {syncStatus === 'syncing' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  ) : syncStatus === 'synced' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <CloudOff className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  {statusText}
                </span>
                {(stepTrackingActive || stepTrackingAwaitingTap) && (
                  <div className="text-[11px] text-emerald-400/90 mt-0.5 pl-5">
                    {stepTrackingActive
                      ? 'Step tracker active'
                      : 'Tap anywhere to allow step motion sensor'}
                  </div>
                )}
              </div>
              {lastSyncedAt && (
                <span className="font-mono-num text-zinc-500 shrink-0">
                  {new Date(lastSyncedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            {authError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {authError}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setBackupNotice(null);
                  await onSyncNow();
                }}
                disabled={syncStatus === 'syncing'}
                className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                Sync Now
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  onClose();
                }}
                className="py-2 px-3 rounded-xl bg-zinc-900 hover:bg-rose-500/15 border border-zinc-800 hover:border-rose-500/30 text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            {backupControls}
          </div>
        )}
      </div>
    </div>
  );
}
