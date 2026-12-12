import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [wasOffline, setWasOffline] = useState(false);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      setWasOffline(true);
      setShowReconnected(false);
    } else if (wasOffline) {
      setShowReconnected(true);
      const timer = setTimeout(() => {
        setShowReconnected(false);
        setWasOffline(false);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, wasOffline]);

  if (showReconnected) {
    return (
      <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-950/90 border border-emerald-500/50 px-3.5 py-2 text-xs font-medium text-emerald-200 shadow-xl backdrop-blur-md animate-in slide-in-from-bottom-2 duration-300">
        <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>Connected — Cloud sync restored</span>
      </div>
    );
  }

  if (isOnline) {
    return null;
  }

  return (
    <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2.5 rounded-xl bg-amber-950/90 border border-amber-500/50 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md animate-in slide-in-from-bottom-2 duration-300">
      <div className="relative flex items-center justify-center">
        <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
        <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
      </div>
      <div>
        <span className="font-semibold text-amber-100">Offline Mode</span>
        <span className="text-amber-300/90 ml-1.5 hidden sm:inline">Logging and companions active. Changes sync when online.</span>
      </div>
    </div>
  );
};
