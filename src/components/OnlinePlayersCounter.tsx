'use client';

import { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { getOrCreateGuestId } from '@/lib/chat';
import { logger } from '@/lib/logger';

const HEARTBEAT_INTERVAL_MS = 60000;
export const PRESENCE_COOLDOWN_MS = 30000;
const PRESENCE_STORAGE_KEY = 'wordrush.presence-sync';

interface PresenceCache {
  activeUsers: number;
  syncedAt: number;
}

let lastPresenceSyncAt = 0;
let lastPresenceCount = 0;
let presenceInFlight: Promise<number | null> | null = null;

export function shouldSyncPresence(
  lastSyncedAt: number,
  nowMs: number,
  cooldownMs: number = PRESENCE_COOLDOWN_MS
): boolean {
  return lastSyncedAt <= 0 || nowMs - lastSyncedAt >= cooldownMs;
}

function readStoredPresence(): PresenceCache | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(PRESENCE_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PresenceCache>;
    if (typeof parsed.syncedAt === 'number' && typeof parsed.activeUsers === 'number') {
      return { activeUsers: parsed.activeUsers, syncedAt: parsed.syncedAt };
    }
  } catch {
    return null;
  }
  return null;
}

function writeStoredPresence(cache: PresenceCache): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.setItem(PRESENCE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    return;
  }
}

export default function OnlinePlayersCounter() {
  const [onlineCount, setOnlineCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const stored = readStoredPresence();
    if (stored) {
      if (stored.syncedAt > lastPresenceSyncAt) {
        lastPresenceSyncAt = stored.syncedAt;
        lastPresenceCount = stored.activeUsers;
      }
      if (stored.activeUsers > 0) {
        setOnlineCount(stored.activeUsers);
      }
    } else if (lastPresenceCount > 0) {
      setOnlineCount(lastPresenceCount);
    }

    async function syncPresence(force = false) {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      const now = Date.now();
      if (!force && !shouldSyncPresence(lastPresenceSyncAt, now, PRESENCE_COOLDOWN_MS)) {
        if (isMounted && lastPresenceCount > 0) {
          setOnlineCount(lastPresenceCount);
        }
        return;
      }

      if (presenceInFlight) {
        const count = await presenceInFlight;
        if (isMounted && typeof count === 'number') {
          setOnlineCount(count);
        }
        return;
      }

      lastPresenceSyncAt = now;
      presenceInFlight = (async () => {
        try {
          const { id: guestId } = getOrCreateGuestId();
          const response = await fetch('/api/active-users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ guestId }),
          });
          if (response.status === 429) {
            lastPresenceSyncAt = Date.now();
            writeStoredPresence({ activeUsers: lastPresenceCount, syncedAt: lastPresenceSyncAt });
            return null;
          }
          if (response.ok) {
            const data = await response.json();
            const activeUsers = data?.data?.activeUsers;
            if (typeof activeUsers === 'number') {
              lastPresenceCount = activeUsers;
              lastPresenceSyncAt = Date.now();
              writeStoredPresence({ activeUsers, syncedAt: lastPresenceSyncAt });
              return activeUsers;
            }
          }
        } catch (error) {
          logger.error('Error syncing active users:', error);
        }
        return null;
      })();

      try {
        const activeUsers = await presenceInFlight;
        if (isMounted && typeof activeUsers === 'number') {
          setOnlineCount(activeUsers);
        }
      } finally {
        presenceInFlight = null;
      }
    }

    function startPolling() {
      if (intervalId !== null) {
        return;
      }
      intervalId = setInterval(() => {
        void syncPresence(false);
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
        void syncPresence(false);
        startPolling();
      }
    }

    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      void syncPresence(false);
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

  const label = `${onlineCount} ${onlineCount === 1 ? 'player' : 'players'} typing`;

  return (
    <div
      className="hidden sm:flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400 wr-text-secondary shrink-0 whitespace-nowrap"
      title={label}
      aria-label={label}
    >
      <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
      <span className="tabular-nums font-medium">{onlineCount}</span>
      <span className="hidden xl:inline">
        {onlineCount === 1 ? 'player typing' : 'players typing'}
      </span>
    </div>
  );
}
