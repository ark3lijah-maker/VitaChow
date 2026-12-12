import { Check, Cloud, CloudOff, Loader2, LogOut, RefreshCw, X } from 'lucide-react';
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
  onLoginGoogle: () => Promise<boolean>;
  onLogout: () => Promise<void>;
  onSyncNow: () => Promise<void>;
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
  onLoginGoogle,
  onLogout,
  onSyncNow,
}: AccountModalProps) {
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
    const ok = await onLoginGoogle();
    if (ok) {
      onClose();
    }
  };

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
            <h2 className="text-base font-semibold text-zinc-100">VitaChow Account &amp; Cloud Sync</h2>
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
              back up and sync your meals, nutrition targets, water, steps, 42 character XP bars,
              coins, and cosmetics across devices. Your locally logged data is preserved
              automatically on first sign-in.
            </p>

            {typeof window !== 'undefined' &&
              !window.location.hostname.endsWith('.run.app') &&
              window.location.hostname !== 'localhost' &&
              !isSameOriginAuthDomain() && (
                <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 leading-relaxed space-y-1">
                  {isIOSDevice() && isStandalonePWA() ? (
                    <p>
                      iPhone Home Screen apps block cross-site Google popups. Open{' '}
                      <span className="font-mono text-amber-100">{window.location.hostname}</span>{' '}
                      in Safari after authorizing the domain in Firebase, or set{' '}
                      <span className="font-mono text-amber-100">
                        VITE_FIREBASE_AUTH_DOMAIN={window.location.host}
                      </span>{' '}
                      on Vercel.
                    </p>
                  ) : (
                    <p>
                      External host detected: make sure{' '}
                      <span className="font-mono text-amber-100">{window.location.hostname}</span>{' '}
                      is added under Firebase Console → Authentication → Settings → Authorized
                      domains.
                    </p>
                  )}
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

            <div className="flex items-center justify-between text-xs bg-zinc-950/60 border border-zinc-800/70 rounded-xl px-3.5 py-2.5">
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
              {lastSyncedAt && (
                <span className="font-mono-num text-zinc-500">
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
                onClick={onSyncNow}
                disabled={syncStatus === 'syncing'}
                className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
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
          </div>
        )}
      </div>
    </div>
  );
}
