'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const syncStatus = () => {
      setIsOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    };

    syncStatus();
    window.addEventListener('offline', syncStatus);
    window.addEventListener('online', syncStatus);

    return () => {
      window.removeEventListener('offline', syncStatus);
      window.removeEventListener('online', syncStatus);
    };
  }, []);

  if (!isOffline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[60px] sm:top-[68px] left-0 right-0 z-40 border-b border-yellow-500/30 bg-zinc-900/95 px-4 py-2 text-center text-xs sm:text-sm text-yellow-300 backdrop-blur-md"
    >
      <span className="inline-flex items-center justify-center gap-2">
        <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>You are offline — score saving and live updates will resume when reconnected.</span>
      </span>
    </div>
  );
}
