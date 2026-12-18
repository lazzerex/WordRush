'use client';

import { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { getOrCreateGuestId } from '@/lib/chat';
import { logger } from '@/lib/logger';

const HEARTBEAT_INTERVAL_MS = 60000;

export default function OnlinePlayersCounter() {
  const [onlineCount, setOnlineCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    async function syncPresence() {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      try {
        const { id: guestId } = getOrCreateGuestId();
        const response = await fetch('/api/active-users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guestId }),
        });
        if (response.ok) {
          const data = await response.json();
          const activeUsers = data?.data?.activeUsers;
          if (isMounted && typeof activeUsers === 'number') {
            setOnlineCount(activeUsers);
          }
        }
      } catch (error) {
        logger.error('Error syncing active users:', error);
      }
    }

    function startPolling() {
      if (intervalId !== null) {
        return;
      }
      intervalId = setInterval(() => {
        void syncPresence();
      }, HEARTBEAT_INTERVAL_MS);
    }

    function stopPolling() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        stopPolling();
      } else {
        void syncPresence();
        startPolling();
      }
    }

    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      void syncPresence();
      startPolling();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  if (onlineCount === 0) {
    return null;
  }

  return (
    <div
      className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400 wr-text-secondary shrink-0"
      aria-label={`${onlineCount} ${onlineCount === 1 ? 'player' : 'players'} typing`}
    >
      <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
      <span className="tabular-nums font-medium">{onlineCount}</span>
      <span className="hidden xl:inline">
        {onlineCount === 1 ? 'player typing' : 'players typing'}
      </span>
    </div>
  );
}
