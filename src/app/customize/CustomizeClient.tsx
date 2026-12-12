'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Navigation from '@/components/Navigation';
import AppLink from '@/components/AppLink';
import { Palette, Lock, Check, Settings, ShoppingCart } from 'lucide-react';
import type { Theme } from '@/types/database';
import { createSynchronousActionLock } from '@/lib/actionLock';
import { applyThemeVariables, storeThemePreference } from '@/lib/theme';
import { broadcastThemeEvent } from '@/lib/ui-events';
import { useSupabase } from '@/components/SupabaseProvider';
import { logger } from '@/lib/logger';

export interface CustomizeThemeWithOwnership extends Theme {
  owned: boolean;
}

interface CustomizeClientProps {
  initialThemes?: CustomizeThemeWithOwnership[];
  initialActiveThemeId?: string | null;
}

export default function CustomizeClient({
  initialThemes,
  initialActiveThemeId,
}: CustomizeClientProps) {
  const [themes, setThemes] = useState<CustomizeThemeWithOwnership[]>(initialThemes ?? []);
  const [activeThemeId, setActiveThemeId] = useState<string | null>(initialActiveThemeId ?? null);
  const [loading, setLoading] = useState(initialThemes === undefined);
  const [applying, setApplying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const applyLockRef = useRef(createSynchronousActionLock());
  const { supabase, isInitialized } = useSupabase();

  const applyThemeSelection = useCallback((theme: CustomizeThemeWithOwnership) => {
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

  const loadCustomizeData = useCallback(async () => {
    if (!supabase) return;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      // Get user's active theme
      const { data: settings } = await supabase
        .from('user_settings')
        .select('active_theme_id')
        .eq('user_id', user.id)
        .single();

      setActiveThemeId(settings?.active_theme_id || null);

      // Get all themes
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

      if (settings?.active_theme_id) {
        const activeTheme = themesWithOwnership.find((t) => t.id === settings.active_theme_id);
        if (activeTheme) {
          applyThemeSelection(activeTheme);
        }
      }
    } catch (error) {
      logger.error('Error loading customize data:', error);
      setMessage({ text: 'Failed to load themes', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [supabase, applyThemeSelection]);

  useEffect(() => {
    if (initialThemes !== undefined) {
      if (initialActiveThemeId) {
        const activeTheme = initialThemes.find((t) => t.id === initialActiveThemeId);
        if (activeTheme) {
          applyThemeSelection(activeTheme);
        }
      }
      return;
    }
    if (!supabase || !isInitialized) return;
    void loadCustomizeData();
  }, [
    initialThemes,
    initialActiveThemeId,
    supabase,
    isInitialized,
    loadCustomizeData,
    applyThemeSelection,
  ]);

  const applyTheme = async (theme: CustomizeThemeWithOwnership) => {
    if (!theme.owned) {
      setMessage({ text: 'You need to buy this theme from the shop first!', type: 'error' });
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
        setMessage({ text: `${theme.display_name} theme applied successfully!`, type: 'success' });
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
        <Navigation />
        <main className="pt-24 pb-12 px-4">
          <div className="max-w-6xl mx-auto">
            <div className="animate-pulse">
              <div className="h-10 w-48 bg-zinc-800 rounded mb-8"></div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-64 bg-zinc-800 rounded-xl"></div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const ownedThemes = themes.filter((t) => t.owned);

  return (
    <div className="min-h-screen bg-zinc-900 wr-bg-primary wr-text-primary">
      <Navigation />
      <main className="pt-24 pb-12 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mb-1.5 flex items-center gap-3 wr-text-primary">
                <Settings className="w-7 h-7 text-yellow-500" aria-hidden="true" />
                Customize
              </h1>
              <p className="text-sm text-zinc-400 wr-text-secondary">Choose your preferred theme</p>
            </div>
            <AppLink
              href="/shop"
              loadingMessage="Loading shop…"
              className="self-start sm:self-auto px-4 py-2.5 text-yellow-400 hover:text-yellow-300 transition-colors duration-150 font-medium text-sm flex items-center gap-2 rounded-lg hover:bg-yellow-500/10 border border-yellow-500/20"
            >
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              <span>Shop</span>
            </AppLink>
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
            {ownedThemes.map((theme) => {
              const isActive = theme.id === activeThemeId;

              return (
                <div
                  key={theme.id}
                  className={`bg-zinc-800/60 border rounded-xl p-5 transition-colors duration-150 ${
                    isActive
                      ? 'border-yellow-500 wr-surface'
                      : 'border-zinc-700/70 hover:border-zinc-600 wr-surface'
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
                    {isActive && (
                      <div
                        className="absolute top-2 right-2 bg-yellow-500 text-zinc-950 p-1.5 rounded-full"
                        aria-label="Active theme"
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
                  ) : (
                    <button
                      type="button"
                      onClick={() => applyTheme(theme)}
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
                  )}
                </div>
              );
            })}
          </div>

          {themes.filter((t) => !t.owned).length > 0 && (
            <div className="mt-12">
              <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 mb-2 flex items-center gap-2 wr-text-primary">
                <Lock className="w-5 h-5 text-zinc-400" aria-hidden="true" />
                Locked Themes
              </h2>
              <p className="text-sm text-zinc-400 mb-6 wr-text-secondary">
                Visit the{' '}
                <AppLink
                  href="/shop"
                  loadingMessage="Loading shop…"
                  className="text-yellow-400 hover:underline font-medium"
                >
                  WordRush Shop
                </AppLink>{' '}
                to purchase these themes.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {themes
                  .filter((t) => !t.owned)
                  .map((theme) => (
                    <div
                      key={theme.id}
                      className="bg-zinc-800/40 border border-zinc-700/60 rounded-xl p-5 opacity-75 wr-surface-muted"
                    >
                      <div
                        className="h-32 rounded-lg mb-4 p-4 flex items-center justify-center relative overflow-hidden border border-zinc-700/40"
                        style={{
                          background: theme.preview_colors.background,
                          color: theme.preview_colors.text,
                          filter: 'grayscale(50%)',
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
                        <div className="absolute inset-0 bg-zinc-900/45 flex items-center justify-center">
                          <Lock className="w-7 h-7 text-zinc-300" aria-hidden="true" />
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-zinc-200 mb-1.5 wr-text-secondary">
                        {theme.display_name}
                      </h3>
                      <p className="text-sm text-zinc-400 mb-4 line-clamp-2 wr-text-tertiary">
                        {theme.description}
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          setMessage({
                            text: `You need to buy ${theme.display_name} from the shop first!`,
                            type: 'error',
                          })
                        }
                        className="w-full py-2.5 bg-zinc-800/70 border border-zinc-700/60 text-zinc-300 rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-zinc-800 transition-colors duration-150"
                      >
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        Locked
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {ownedThemes.length === 0 && (
            <div className="text-center py-16">
              <Palette className="w-12 h-12 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
              <p className="text-sm text-zinc-400 mb-4 wr-text-secondary">
                You don&apos;t have any themes yet!
              </p>
              <AppLink
                href="/shop"
                loadingMessage="Loading shop…"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-yellow-500 text-zinc-950 rounded-lg text-sm font-semibold hover:bg-yellow-400 transition-colors duration-150 wr-accent-bg"
              >
                Visit Shop
              </AppLink>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
