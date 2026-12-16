'use client';

import { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { getOrCreateGuestId } from '@/lib/chat';
import { logger } from '@/lib/logger';

export default function OnlinePlayersCounter() {
  const [onlineCount, setOnlineCount] = useState(0);

  useEffect(() => {
    let isMounted = true;

    // Fetch active users count
    async function fetchActiveUsers() {
      try {
        const response = await fetch('/api/active-users');
        if (response.ok) {
          const data = await response.json();
          if (isMounted) {
            setOnlineCount(data.data.activeUsers);
          }
        }
      } catch (error) {
        logger.error('Error fetching active users:', error);
      }
    }

    // Mark current user as active (guestId is ignored server-side if the
    // caller turns out to be authenticated)
    async function markActive() {
      try {
        const { id: guestId } = getOrCreateGuestId();
        await fetch('/api/active-users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guestId }),
        });
      } catch (error) {
        logger.error('Error marking user active:', error);
      }
    }

    // Initial fetch
    void fetchActiveUsers();
    void markActive();

    // Update every 30 seconds
    const interval = setInterval(() => {
      void fetchActiveUsers();
      void markActive();
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(interval);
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
