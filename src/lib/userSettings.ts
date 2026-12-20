export type CaretStyle = 'line' | 'block' | 'underline';
export type TypingFontSize = 'sm' | 'md' | 'lg';
export type DefaultLanguage = 'en' | 'vi';

export interface UserAppSettings {
  soundEnabled: boolean;
  caretStyle: CaretStyle;
  fontSize: TypingFontSize;
  reducedMotion: boolean;
  defaultLanguage: DefaultLanguage;
}

export const CARET_STYLES: readonly CaretStyle[] = ['line', 'block', 'underline'] as const;
export const TYPING_FONT_SIZES: readonly TypingFontSize[] = ['sm', 'md', 'lg'] as const;
export const DEFAULT_LANGUAGES: readonly DefaultLanguage[] = ['en', 'vi'] as const;

export const USER_SETTINGS_STORAGE_KEY = 'wordrush_app_settings_v1';
export const USER_SETTINGS_EVENT = 'wordrush:settingsUpdated';

export const DEFAULT_USER_SETTINGS: UserAppSettings = {
  soundEnabled: false,
  caretStyle: 'line',
  fontSize: 'md',
  reducedMotion: false,
  defaultLanguage: 'en',
};

export function sanitizeUserAppSettings(input: unknown): UserAppSettings {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_USER_SETTINGS };
  }

  const raw = input as Record<string, unknown>;
  const soundEnabled = typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : false;
  const caretStyle = CARET_STYLES.includes(raw.caretStyle as CaretStyle)
    ? (raw.caretStyle as CaretStyle)
    : DEFAULT_USER_SETTINGS.caretStyle;
  const fontSize = TYPING_FONT_SIZES.includes(raw.fontSize as TypingFontSize)
    ? (raw.fontSize as TypingFontSize)
    : DEFAULT_USER_SETTINGS.fontSize;
  const reducedMotion = typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : false;
  const defaultLanguage = DEFAULT_LANGUAGES.includes(raw.defaultLanguage as DefaultLanguage)
    ? (raw.defaultLanguage as DefaultLanguage)
    : DEFAULT_USER_SETTINGS.defaultLanguage;

  return {
    soundEnabled,
    caretStyle,
    fontSize,
    reducedMotion,
    defaultLanguage,
  };
}

export function parseStoredUserAppSettings(raw: string | null): UserAppSettings {
  if (!raw) {
    return { ...DEFAULT_USER_SETTINGS };
  }
  try {
    return sanitizeUserAppSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function getStoredUserAppSettings(): UserAppSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_USER_SETTINGS };
  }
  try {
    return parseStoredUserAppSettings(window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveUserAppSettings(settings: UserAppSettings): UserAppSettings {
  const sanitized = sanitizeUserAppSettings(settings);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      return sanitized;
    }
    applyReducedMotionSetting(sanitized.reducedMotion);
    window.dispatchEvent(
      new CustomEvent<UserAppSettings>(USER_SETTINGS_EVENT, { detail: sanitized })
    );
  }
  return sanitized;
}

export function applyReducedMotionSetting(enabled: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (enabled) {
    document.documentElement.setAttribute('data-reduced-motion', 'true');
  } else {
    document.documentElement.removeAttribute('data-reduced-motion');
  }
}

export function getTypingFontSizeClass(fontSize: TypingFontSize): string {
  if (fontSize === 'sm') {
    return 'text-xl sm:text-2xl md:text-3xl';
  }
  if (fontSize === 'lg') {
    return 'text-3xl sm:text-4xl md:text-5xl';
  }
  return 'text-2xl sm:text-3xl md:text-4xl';
}

let sharedAudioContext: AudioContext | null = null;

export function playKeystrokeSound(isCorrect: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    if (!sharedAudioContext) {
      sharedAudioContext = new AudioCtx();
    }
    if (sharedAudioContext.state === 'suspended') {
      void sharedAudioContext.resume();
    }
    const now = sharedAudioContext.currentTime;
    const osc = sharedAudioContext.createOscillator();
    const gain = sharedAudioContext.createGain();
    osc.type = isCorrect ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(isCorrect ? 520 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isCorrect ? 260 : 120, now + 0.03);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(sharedAudioContext.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  } catch {
    return;
  }
}
