'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Globe, RotateCcw, Settings, Sparkles, Type, Volume2 } from 'lucide-react';
import AppLink from '@/components/AppLink';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  DEFAULT_USER_SETTINGS,
  getStoredUserAppSettings,
  getTypingFontSizeClass,
  playKeystrokeSound,
  sanitizeUserAppSettings,
  saveUserAppSettings,
  type CaretStyle,
  type DefaultLanguage,
  type TypingFontSize,
  type UserAppSettings,
} from '@/lib/userSettings';

const CARET_OPTIONS: Array<{ value: CaretStyle; label: string }> = [
  { value: 'line', label: 'Line' },
  { value: 'block', label: 'Block' },
  { value: 'underline', label: 'Underline' },
];

const FONT_SIZE_OPTIONS: Array<{ value: TypingFontSize; label: string }> = [
  { value: 'sm', label: 'Small' },
  { value: 'md', label: 'Medium' },
  { value: 'lg', label: 'Large' },
];

const LANGUAGE_OPTIONS: Array<{ value: DefaultLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'vi', label: 'Tiếng Việt' },
];

export default function SettingsClient() {
  const { supabase } = useSupabase();
  const [settings, setSettings] = useState<UserAppSettings>(DEFAULT_USER_SETTINGS);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const mutatedRef = useRef(false);

  useEffect(() => {
    const stored = getStoredUserAppSettings();
    setSettings(stored);

    if (!supabase) {
      return;
    }

    let cancelled = false;
    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (cancelled || !data.session?.user) {
          return;
        }
        const response = await fetch('/api/user/preferences');
        if (cancelled || !response.ok) {
          return;
        }
        const payload = await response.json();
        if (cancelled || !payload?.persisted || !payload?.data?.settings || mutatedRef.current) {
          return;
        }
        const remote = saveUserAppSettings(sanitizeUserAppSettings(payload.data.settings));
        setSettings(remote);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const updateSettings = useCallback(
    (patch: Partial<UserAppSettings>) => {
      mutatedRef.current = true;
      setSettings((prev) => {
        const next = saveUserAppSettings({ ...prev, ...patch });
        if (supabase) {
          void supabase.auth
            .getSession()
            .then(({ data }) => {
              if (!data.session?.user) {
                return;
              }
              return fetch('/api/user/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ settings: next }),
              });
            })
            .catch(() => {});
        }
        return next;
      });
      setStatusMessage('Settings saved.');
    },
    [supabase]
  );

  const handleResetDefaults = () => {
    updateSettings(DEFAULT_USER_SETTINGS);
    setStatusMessage('Settings reset to defaults.');
  };

  const optionButtonClass = (active: boolean) =>
    `min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors duration-150 ${
      active
        ? 'border-yellow-500/60 bg-yellow-500/15 text-yellow-300 wr-accent'
        : 'border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
    }`;

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="pt-24 pb-20 px-4">
        <div className="mx-auto w-full max-w-3xl space-y-6">
          <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-500 text-zinc-950 wr-accent-bg">
                  <Settings className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100">Settings</h1>
                  <p className="text-sm text-zinc-400">
                    Customize typing audio, caret appearance, typography, and motion.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/70 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:bg-zinc-800"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset defaults
              </button>
            </div>
            {statusMessage && (
              <p role="status" className="mt-4 text-xs font-medium text-green-300">
                {statusMessage}
              </p>
            )}
          </div>

          <section
            aria-labelledby="settings-typing-preview"
            className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 wr-surface space-y-3"
          >
            <h2
              id="settings-typing-preview"
              className="text-xs font-semibold uppercase tracking-wider text-zinc-400"
            >
              Live preview
            </h2>
            <div className="rounded-lg border border-zinc-700/70 bg-zinc-900/80 px-5 py-6 overflow-x-auto">
              <p
                className={`${getTypingFontSizeClass(settings.fontSize)} font-mono roboto-mono leading-relaxed whitespace-nowrap`}
              >
                <span className="text-green-400">quick</span>{' '}
                <span className="relative inline-block">
                  <span className="wr-text-primary">br</span>
                  <span className="wr-text-tertiary">own</span>
                  {settings.caretStyle === 'line' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 w-[2px] h-[1.25em] bg-yellow-400 rounded"
                      style={{ transform: 'translate3d(calc(2ch - 1px), -50%, 0)' }}
                    />
                  )}
                  {settings.caretStyle === 'block' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 w-[1ch] h-[1.25em] bg-yellow-400/35 border border-yellow-400 rounded-sm"
                      style={{ transform: 'translate3d(2ch, -50%, 0)' }}
                    />
                  )}
                  {settings.caretStyle === 'underline' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 bottom-0 w-[1ch] h-[3px] bg-yellow-400 rounded"
                      style={{ transform: 'translate3d(2ch, 0, 0)' }}
                    />
                  )}
                </span>{' '}
                <span className="wr-text-tertiary">fox</span>
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-zinc-700/70 bg-zinc-800/70 p-6 sm:p-8 wr-surface space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-700/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Volume2 className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  <span>Keystroke sound</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Play a subtle synthesized click while typing.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => playKeystrokeSound(true)}
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-900/70 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors duration-150 hover:bg-zinc-800"
                >
                  Test sound
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.soundEnabled}
                  aria-label="Toggle keystroke sound"
                  onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
                  className={optionButtonClass(settings.soundEnabled)}
                >
                  {settings.soundEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-700/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Type className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  <span>Caret style</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Choose the active cursor indicator inside the typing workbench.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {CARET_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={settings.caretStyle === option.value}
                    onClick={() => updateSettings({ caretStyle: option.value })}
                    className={optionButtonClass(settings.caretStyle === option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-700/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Type className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  <span>Typing font size</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Adjust word display size during typing tests.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {FONT_SIZE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={settings.fontSize === option.value}
                    onClick={() => updateSettings({ fontSize: option.value })}
                    className={optionButtonClass(settings.fontSize === option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-700/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Sparkles className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  <span>Reduced motion</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Disable caret glide, count-up animations, and dock transitions across WordRush.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reducedMotion}
                aria-label="Toggle reduced motion"
                onClick={() => updateSettings({ reducedMotion: !settings.reducedMotion })}
                className={optionButtonClass(settings.reducedMotion)}
              >
                {settings.reducedMotion ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Globe className="w-4 h-4 text-yellow-400" aria-hidden="true" />
                  <span>Default language</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Default word pool language loaded when opening the typing test.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {LANGUAGE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={settings.defaultLanguage === option.value}
                    onClick={() => updateSettings({ defaultLanguage: option.value })}
                    className={optionButtonClass(settings.defaultLanguage === option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-sm">
            <AppLink
              href="/"
              loadingMessage="Loading typing test…"
              className="inline-flex items-center gap-2 text-zinc-400 hover:text-zinc-100 transition-colors duration-150"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to typing test
            </AppLink>
            <AppLink
              href="/customize"
              loadingMessage="Loading theme customizer…"
              className="font-medium text-zinc-300 hover:text-yellow-400 transition-colors duration-150"
            >
              Customize themes
            </AppLink>
          </div>
        </div>
      </main>
    </div>
  );
}
