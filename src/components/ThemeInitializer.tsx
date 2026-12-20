'use client';

import { useEffect } from 'react';
import {
  applyThemeVariables,
  getStoredThemePreference,
  storeThemePreference,
  clearThemePreference,
} from '@/lib/theme';
import { THEME_EVENT, ThemeEventDetail } from '@/lib/ui-events';
import {
  USER_SETTINGS_EVENT,
  applyReducedMotionSetting,
  getStoredUserAppSettings,
  type UserAppSettings,
} from '@/lib/userSettings';
import { useSupabase } from '@/components/SupabaseProvider';

const ThemeInitializer = () => {
  const { supabase } = useSupabase();

  useEffect(() => {
    const syncReducedMotion = () => {
      applyReducedMotionSetting(getStoredUserAppSettings().reducedMotion);
    };
    const handleSettingsEvent = (event: Event) => {
      const detail = (event as CustomEvent<UserAppSettings>).detail;
      if (detail) {
        applyReducedMotionSetting(detail.reducedMotion);
      }
    };
    syncReducedMotion();
    window.addEventListener(USER_SETTINGS_EVENT, handleSettingsEvent as EventListener);
    return () => {
      window.removeEventListener(USER_SETTINGS_EVENT, handleSettingsEvent as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    const applyAndPersistTheme = (detail: {
      themeId: string;
      cssVariables: Record<string, string>;
      themeName?: string;
    }) => {
      applyThemeVariables(detail.cssVariables);
      storeThemePreference({
        themeId: detail.themeId,
        cssVariables: detail.cssVariables,
        themeName: detail.themeName,
        updatedAt: new Date().toISOString(),
      });
    };

    const loadInitialTheme = async () => {
      const stored = getStoredThemePreference();
      if (stored) {
        applyThemeVariables(stored.cssVariables);
      } else {
        applyThemeVariables(null);
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) {
        if (!user) {
          clearThemePreference();
        }
        return;
      }

      const { data: settings } = await supabase
        .from('user_settings')
        .select('active_theme_id')
        .eq('user_id', user.id)
        .single();

      if (!settings?.active_theme_id || cancelled) {
        if (!settings?.active_theme_id) {
          clearThemePreference();
        }
        return;
      }

      const { data: theme } = await supabase
        .from('themes')
        .select('id, display_name, css_variables')
        .eq('id', settings.active_theme_id)
        .single();

      if (!theme || cancelled) {
        return;
      }

      applyAndPersistTheme({
        themeId: theme.id,
        cssVariables: theme.css_variables || {},
        themeName: theme.display_name,
      });
    };

    const handleThemeEvent = (event: Event) => {
      const detail = (event as CustomEvent<ThemeEventDetail>).detail;
      if (!detail) {
        return;
      }
      applyAndPersistTheme({
        themeId: detail.themeId,
        cssVariables: detail.cssVariables,
        themeName: detail.themeName,
      });
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        clearThemePreference();
        applyThemeVariables(null);
      } else {
        void loadInitialTheme();
      }
    });

    window.addEventListener(THEME_EVENT, handleThemeEvent as EventListener);
    void loadInitialTheme();

    return () => {
      cancelled = true;
      subscription.unsubscribe();
      window.removeEventListener(THEME_EVENT, handleThemeEvent as EventListener);
    };
  }, [supabase]);

  return null;
};

export default ThemeInitializer;
