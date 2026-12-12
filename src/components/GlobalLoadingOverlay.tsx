'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LOADING_EVENT, LoadingEventDetail } from '@/lib/ui-events';

const DEFAULT_MESSAGE = 'Loading…';

const GlobalLoadingOverlay = () => {
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [shouldRender, setShouldRender] = useState(false);
  const [visible, setVisible] = useState(false);
  const hideTimeoutRef = useRef<number | null>(null);
  const pathname = usePathname();

  const clearHideTimeout = useCallback(() => {
    if (hideTimeoutRef.current !== null) {
      window.clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  }, []);

  const showOverlay = useCallback(
    (nextMessage?: string) => {
      clearHideTimeout();
      setMessage(nextMessage || DEFAULT_MESSAGE);
      setShouldRender(true);
      requestAnimationFrame(() => setVisible(true));
    },
    [clearHideTimeout]
  );

  const hideOverlay = useCallback(() => {
    setVisible(false);
    clearHideTimeout();
    hideTimeoutRef.current = window.setTimeout(() => {
      setShouldRender(false);
    }, 220);
  }, [clearHideTimeout]);

  useEffect(() => {
    if (!shouldRender) {
      return;
    }

    hideOverlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<LoadingEventDetail>).detail;
      if (!detail) {
        return;
      }

      if (detail.active) {
        showOverlay(detail.message);
      } else {
        hideOverlay();
      }
    };

    window.addEventListener(LOADING_EVENT, handler as EventListener);
    return () => {
      window.removeEventListener(LOADING_EVENT, handler as EventListener);
      clearHideTimeout();
    };
  }, [clearHideTimeout, hideOverlay, showOverlay]);

  if (!shouldRender) {
    return null;
  }

  return (
    <div
      className={`fixed top-0 left-0 right-0 z-[1000] pointer-events-none transition-opacity duration-150 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="h-0.5 w-full bg-zinc-800/80 overflow-hidden">
        <div
          className={`h-full bg-yellow-500 wr-accent-bg transition-all duration-300 ease-out ${
            visible ? 'w-3/4' : 'w-full'
          }`}
        />
      </div>
      <span className="sr-only">{message}</span>
    </div>
  );
};

export default GlobalLoadingOverlay;
