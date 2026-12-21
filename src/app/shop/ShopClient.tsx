'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AppLink from '@/components/AppLink';
import { Coins, Lock, Check, Palette } from 'lucide-react';
import type { Theme } from '@/types/database';
import { createSynchronousActionLock } from '@/lib/actionLock';
import { applyThemeVariables, storeThemePreference } from '@/lib/theme';
import { broadcastCoinsEvent, broadcastThemeEvent } from '@/lib/ui-events';
import { useSupabase } from '@/components/SupabaseProvider';
import { logger } from '@/lib/logger';

export interface ShopThemeWithOwnership extends Theme {
  owned: boolean;
}

interface ShopClientProps {
  initialThemes?: ShopThemeWithOwnership[];
  initialCoins?: number;
  initialActiveThemeId?: string | null;
}

export default function ShopClient({
  initialThemes,
  initialCoins,
  initialActiveThemeId,
}: ShopClientProps) {
  const [themes, setThemes] = useState<ShopThemeWithOwnership[]>(initialThemes ?? []);
  const [userCoins, setUserCoins] = useState<number>(initialCoins ?? 0);
  const [activeThemeId, setActiveThemeId] = useState<string | null>(initialActiveThemeId ?? null);
  const [loading, setLoading] = useState(initialThemes === undefined);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const purchaseLockRef = useRef(createSynchronousActionLock());
  const applyLockRef = useRef(createSynchronousActionLock());
  const { supabase, isInitialized } = useSupabase();

  const applyThemeSelection = useCallback((theme: ShopThemeWithOwnership) => {
    applyThemeVariables(theme.css_variables || null);
    storeThemePreference({
      themeId: theme.id,
      cssVariables: theme.css_variables || {},
      themeName: theme.display_name,
      updatedAt: new Date().toISOString(),
    });
    broadcastThemeEvent({
      themeId: theme.id,
      cssVariables: theme.css_variables || {},
      themeName: theme.display_name,
    });
  }, []);

  const loadShopData = useCallback(async () => {
    if (!supabase) return;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      // Get user coins
      const { data: profile } = await supabase
        .from('profiles')
        .select('coins')
        .eq('id', user.id)
        .single();

      setUserCoins(profile?.coins || 0);

      const { data: settings } = await supabase
        .from('user_settings')
        .select('active_theme_id')
        .eq('user_id', user.id)
        .single();

      setActiveThemeId(settings?.active_theme_id || null);

      const { data: allThemes } = await supabase
        .from('themes')
        .select('*')
        .order('price', { ascending: true });

      // Get user's purchased themes
      const { data: userThemes } = await supabase
        .from('user_themes')
        .select('theme_id')
        .eq('user_id', user.id);

      const purchasedThemeIds = new Set(userThemes?.map((ut) => ut.theme_id) || []);

      // Combine data
      const themesWithOwnership = (allThemes || []).map((theme) => ({
        ...theme,
        owned: theme.is_default || purchasedThemeIds.has(theme.id),
      }));

      setThemes(themesWithOwnership);
    } catch (error) {
      logger.error('Error loading shop data:', error);
      setMessage({ text: 'Failed to load shop data', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (initialThemes !== undefined) return;
    if (!supabase || !isInitialized) return;
    void loadShopData();
  }, [initialThemes, supabase, isInitialized, loadShopData]);

  const purchaseTheme = async (theme: ShopThemeWithOwnership) => {
    if (theme.owned) {
      setMessage({ text: 'You already own this theme!', type: 'error' });
      return;
    }

    if (userCoins < theme.price) {
      setMessage({ text: 'Not enough WRCoins!', type: 'error' });
      return;
    }

    await purchaseLockRef.current.run(async () => {
      setPurchasing(theme.id);
      setMessage(null);

      try {
        const response = await fetch('/api/shop/purchase', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ themeId: theme.id }),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          const errorMessage =
            typeof payload?.error === 'string'
              ? payload.error
              : payload?.error?.message || 'Failed to purchase theme. Please try again.';
          setMessage({ text: errorMessage, type: 'error' });
          return;
        }

        const remainingCoins =
          typeof payload?.data?.remainingCoins === 'number'
            ? payload.data.remainingCoins
            : Math.max(0, userCoins - theme.price);

        setUserCoins(remainingCoins);
        broadcastCoinsEvent(remainingCoins);
        setThemes((prev) => prev.map((t) => (t.id === theme.id ? { ...t, owned: true } : t)));
        setMessage({ text: `Successfully purchased ${theme.display_name}!`, type: 'success' });
      } catch (error) {
        logger.error('Error purchasing theme:', error);
        setMessage({ text: 'Failed to purchase theme. Please try again.', type: 'error' });
      } finally {
        setPurchasing(null);
      }
    });
  };

  const applyTheme = async (theme: ShopThemeWithOwnership) => {
    if (!theme.owned) {
      return;
    }

    await applyLockRef.current.run(async () => {
      setApplying(theme.id);
      setMessage(null);
      try {
        const response = await fetch('/api/customize/theme', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ themeId: theme.id }),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          const errorMessage =
            typeof payload?.error === 'string'
              ? payload.error
              : payload?.error?.message || 'Failed to apply theme. Please try again.';
          setMessage({ text: errorMessage, type: 'error' });
          return;
        }

        applyThemeSelection(theme);
        setActiveThemeId(theme.id);
        setMessage({ text: `${theme.display_name} theme applied.`, type: 'success' });
      } catch (error) {
        logger.error('Error applying theme:', error);
        setMessage({ text: 'Failed to apply theme. Please try again.', type: 'error' });
      } finally {
        setApplying(null);
      }
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
        <main className="pt-24 pb-12 px-4">
          <div className="max-w-6xl mx-auto">
            <div className="animate-pulse">
              <div className="h-10 w-48 bg-zinc-800 rounded mb-8"></div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-64 bg-zinc-800 rounded-xl"></div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-12 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mb-1.5 flex items-center gap-3 wr-text-primary">
                <Palette className="w-7 h-7 text-yellow-500 wr-accent" aria-hidden="true" />
                Themes
              </h1>
              <p className="text-sm text-zinc-400 wr-text-secondary">
                Unlock themes with WRCoins and equip any theme you own.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 px-4 py-2.5 bg-yellow-500/10 border border-yellow-500/20 rounded-xl wr-border tabular-nums">
                <Coins className="w-5 h-5 text-yellow-500 wr-accent" aria-hidden="true" />
                <span className="text-xl font-bold text-yellow-500 wr-accent">{userCoins}</span>
                <span className="text-xs text-zinc-400">WRCoins</span>
              </div>
              <AppLink
                href="/customize"
                loadingMessage="Loading my themes…"
                className="px-4 py-2.5 text-yellow-400 hover:text-yellow-300 transition-colors duration-150 font-medium text-sm flex items-center gap-2 rounded-lg hover:bg-yellow-500/10 border border-yellow-500/20 wr-accent"
              >
                <Palette className="w-4 h-4" aria-hidden="true" />
                <span>My Themes</span>
              </AppLink>
            </div>
          </div>

          {message && (
            <div
              role={message.type === 'error' ? 'alert' : 'status'}
              className={`mb-6 p-4 rounded-xl border text-sm ${
                message.type === 'success'
                  ? 'bg-green-500/10 border-green-500/30 text-green-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {message.text}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {themes.map((theme) => {
              const isActive = theme.id === activeThemeId || (!activeThemeId && theme.is_default);
              return (
                <div
                  key={theme.id}
                  className={`bg-zinc-800/60 border rounded-xl p-5 transition-colors duration-150 wr-surface ${
                    isActive ? 'border-yellow-500' : 'border-zinc-700/70 hover:border-zinc-600'
                  }`}
                >
                  <div
                    className="h-32 rounded-lg mb-4 p-4 flex items-center justify-center relative overflow-hidden border border-zinc-700/40"
                    style={{
                      background: theme.preview_colors.background,
                      color: theme.preview_colors.text,
                    }}
                  >
                    <div className="text-center space-y-1.5">
                      <div className="font-mono text-base opacity-70">the quick brown</div>
                      <div
                        className="font-mono text-lg font-bold"
                        style={{ color: theme.preview_colors.accent }}
                      >
                        fox jumps
                      </div>
                    </div>
                    {theme.owned && (
                      <div
                        className={`absolute top-2 right-2 p-1.5 rounded-full ${
                          isActive
                            ? 'bg-yellow-500 text-zinc-950 wr-accent-bg'
                            : 'bg-zinc-900/90 border border-green-500/40 text-green-300'
                        }`}
                        aria-label={isActive ? 'Active theme' : 'Owned'}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <h2 className="text-lg font-bold text-zinc-100 mb-1.5 wr-text-primary">
                    {theme.display_name}
                  </h2>
                  <p className="text-sm text-zinc-400 mb-4 line-clamp-2 wr-text-secondary">
                    {theme.description}
                  </p>

                  {isActive ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 bg-yellow-500/15 border border-yellow-500/30 text-yellow-300 rounded-lg text-sm font-medium flex items-center justify-center gap-2 cursor-default"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      Active
                    </button>
                  ) : theme.owned ? (
                    <button
                      type="button"
                      onClick={() => void applyTheme(theme)}
                      disabled={applying === theme.id}
                      className="w-full py-2.5 bg-zinc-700 text-zinc-100 hover:bg-zinc-600 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors duration-150 wr-surface border wr-border"
                    >
                      {applying === theme.id ? (
                        <span>Applying…</span>
                      ) : (
                        <>
                          <Palette className="w-4 h-4" aria-hidden="true" />
                          Apply Theme
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => purchaseTheme(theme)}
                      disabled={purchasing === theme.id || userCoins < theme.price}
                      className={`w-full py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-150 tabular-nums ${
                        userCoins < theme.price
                          ? 'bg-zinc-800 border border-zinc-700 text-zinc-400 cursor-not-allowed'
                          : 'bg-yellow-500 text-zinc-950 hover:bg-yellow-400 wr-accent-bg'
                      }`}
                    >
                      {purchasing === theme.id ? (
                        <span>Purchasing…</span>
                      ) : userCoins < theme.price ? (
                        <>
                          <Lock className="w-4 h-4" aria-hidden="true" />
                          {theme.price} WRCoins
                        </>
                      ) : (
                        <>
                          <Coins className="w-4 h-4" aria-hidden="true" />
                          {theme.price} WRCoins
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {themes.length === 0 && (
            <div className="text-center py-16">
              <Palette className="w-12 h-12 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
              <p className="text-sm text-zinc-400 wr-text-secondary">
                No themes available yet. Check back later!
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
