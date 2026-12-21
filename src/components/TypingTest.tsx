'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { TestConfigBar } from './TypingTest/TestConfigBar';
import { TestTimer } from './TypingTest/TestTimer';
import { WordsDisplay } from './TypingTest/WordsDisplay';
import { HiddenInput } from './TypingTest/HiddenInput';
import {
  buildWpmProgression,
  calculateElapsedStats,
  calculateStats,
  extractCommittedKeystrokes,
  isFinalWordComplete,
  isPrefetchedSessionUsable,
  normalizeTypingInput,
  resolveTypingShortcutAction,
} from './TypingTest/helpers';
import type {
  DurationOption,
  InitialTypingSession,
  WordStatus,
  KeystrokeData,
  WpmBucket,
} from './TypingTest/types';
import { RESET_TEST_EVENT, broadcastCoinsEvent } from '@/lib/ui-events';
import { getStoredThemePreference } from '@/lib/theme';
import {
  DEFAULT_TEST_CUSTOMIZATION,
  TEST_CUSTOMIZATION_STORAGE_KEY,
  buildCustomizedWordList,
  formatPracticeModeSummary,
  isRankedTestConfig,
  parseStoredTestCustomization,
  sanitizeTestCustomization,
  type TestCustomizationConfig,
} from '@/lib/testCustomization';
import {
  DEFAULT_USER_SETTINGS,
  USER_SETTINGS_EVENT,
  getStoredUserAppSettings,
  playKeystrokeSound,
  sanitizeUserAppSettings,
  saveUserAppSettings,
  type UserAppSettings,
} from '@/lib/userSettings';
import { useSupabase } from '@/components/SupabaseProvider';
import { logger } from '@/lib/logger';

const TestResults = dynamic(
  () => import('./TypingTest/TestResults').then((mod) => mod.TestResults),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="text-sm text-zinc-400">Loading results…</div>
      </div>
    ),
  }
);

const PERSONAL_BESTS_STORAGE_KEY = 'wordrush.personal-bests.v1';

function checkAndUpdateLocalPersonalBest(duration: number, wpm: number): boolean {
  if (typeof window === 'undefined' || wpm <= 0) {
    return false;
  }
  try {
    const raw = window.localStorage.getItem(PERSONAL_BESTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const key = String(duration);
    const previous = typeof parsed[key] === 'number' ? parsed[key] : null;
    if (previous === null) {
      parsed[key] = wpm;
      window.localStorage.setItem(PERSONAL_BESTS_STORAGE_KEY, JSON.stringify(parsed));
      return false;
    }
    if (wpm > previous) {
      parsed[key] = wpm;
      window.localStorage.setItem(PERSONAL_BESTS_STORAGE_KEY, JSON.stringify(parsed));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'vi', label: 'Tiếng Việt' },
];

interface TypingTestProps {
  initialSession?: InitialTypingSession | null;
}

const TypingTest: React.FC<TypingTestProps> = ({ initialSession = null }) => {
  const hasInitialSession = Boolean(initialSession && initialSession.wordList.length > 0);
  const testIdRef = useRef<string | null>(
    hasInitialSession ? (initialSession?.sessionId ?? null) : null
  );

  const { supabase } = useSupabase();

  // State management
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    hasInitialSession ? (initialSession?.language ?? 'en') : 'en'
  );
  const [wordsToType, setWordsToType] = useState<string[]>(
    hasInitialSession ? (initialSession?.wordList ?? []) : []
  );
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(0);
  const [completedElapsedMs, setCompletedElapsedMs] = useState<number>(30_000);
  const [isNewPersonalBest, setIsNewPersonalBest] = useState<boolean>(false);
  const [focusDimmed, setFocusDimmed] = useState<boolean>(false);
  const [isCaretSteady, setIsCaretSteady] = useState<boolean>(false);
  const caretSteadyTimerRef = useRef<number | null>(null);
  const [currentInput, setCurrentInput] = useState<string>('');
  const [correctChars, setCorrectChars] = useState<number>(0);
  const [incorrectChars, setIncorrectChars] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(
    hasInitialSession ? (initialSession?.duration ?? 30) : 30
  );
  const [testActive, setTestActive] = useState<boolean>(false);
  const [testComplete, setTestComplete] = useState<boolean>(false);
  const [selectedDuration, setSelectedDuration] = useState<DurationOption>(
    hasInitialSession ? (initialSession?.duration ?? 30) : 30
  );
  const [customization, setCustomization] = useState<TestCustomizationConfig>(
    DEFAULT_TEST_CUSTOMIZATION
  );
  const [appSettings, setAppSettings] = useState<UserAppSettings>(DEFAULT_USER_SETTINGS);
  const [completedDuration, setCompletedDuration] = useState<number>(
    hasInitialSession ? (initialSession?.duration ?? 30) : 30
  );
  const [wpm, setWpm] = useState<number>(0);
  const [accuracy, setAccuracy] = useState<number>(100);
  const [wpmHistory, setWpmHistory] = useState<WpmBucket[]>([]);
  const [wordStatus, setWordStatus] = useState<WordStatus[]>(() =>
    hasInitialSession ? new Array(initialSession?.wordList.length ?? 0).fill('pending') : []
  );
  const [overlayVisible, setOverlayVisible] = useState<boolean>(true);
  const [isLoadingWords, setIsLoadingWords] = useState<boolean>(!hasInitialSession);
  const [wordPoolError, setWordPoolError] = useState<string | null>(null);
  const [coinsEarned, setCoinsEarned] = useState<number | null>(null);
  const [isSavingResult, setIsSavingResult] = useState<boolean>(false);
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  const [isGuestResult, setIsGuestResult] = useState<boolean>(false);
  const [latestResultMeta, setLatestResultMeta] = useState<{
    id: string;
    userId: string;
    createdAt: string;
  } | null>(null);

  // Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultSavedRef = useRef<boolean>(false);
  const keystrokesRef = useRef<KeystrokeData[]>([]);
  const wordsTypedRef = useRef<string[]>([]);
  const testStartTimeRef = useRef<number>(0);
  const wordsToTypeRef = useRef<string[]>(
    hasInitialSession ? (initialSession?.wordList ?? []) : []
  );
  const correctCharsRef = useRef<number>(0);
  const incorrectCharsRef = useRef<number>(0);
  const sessionRequestIdRef = useRef<number>(0);
  const initialSessionPendingRef = useRef<boolean>(hasInitialSession);
  const prefetchedSessionRef = useRef<(InitialTypingSession & { fetchedAt: number }) | null>(null);
  const isComposingRef = useRef<boolean>(false);
  const preCompositionInputRef = useRef<string>('');
  const tabArmedAtRef = useRef<number | null>(null);
  const wordPoolCacheRef = useRef<Map<string, string[]>>(new Map());
  const rankedWordsRef = useRef<Map<string, string[]>>(
    hasInitialSession && initialSession
      ? new Map([[initialSession.language, initialSession.wordList]])
      : new Map()
  );
  const userMutatedCustomizationRef = useRef<boolean>(false);
  const userMutatedLanguageRef = useRef<boolean>(false);
  const testActiveRef = useRef<boolean>(false);

  const isPracticeMode = !isRankedTestConfig(customization);

  useEffect(() => {
    testActiveRef.current = testActive;
  }, [testActive]);

  useEffect(() => {
    wordsToTypeRef.current = wordsToType;
  }, [wordsToType]);

  useEffect(() => {
    correctCharsRef.current = correctChars;
  }, [correctChars]);

  useEffect(() => {
    incorrectCharsRef.current = incorrectChars;
  }, [incorrectChars]);

  const initializeTest = useCallback((words: string[], duration: DurationOption) => {
    setWordsToType(words);
    setWordStatus(new Array(words.length).fill('pending'));
    setCurrentWordIndex(0);
    setCurrentInput('');
    setCorrectChars(0);
    setIncorrectChars(0);
    setTimeLeft(duration);
    setTestActive(false);
    setTestComplete(false);
    setWpm(0);
    setAccuracy(100);
    setWpmHistory([]);
    setOverlayVisible(true);
    setCoinsEarned(null);
    setIsSavingResult(false);
    setSaveFailed(false);
    setIsGuestResult(false);
    setLatestResultMeta(null);
    resultSavedRef.current = false;
    keystrokesRef.current = [];
    wordsTypedRef.current = [];
    testStartTimeRef.current = 0;
    isComposingRef.current = false;
    preCompositionInputRef.current = '';
  }, []);

  const resetAllState = useCallback((duration: DurationOption) => {
    setCurrentWordIndex(0);
    setCurrentInput('');
    setCorrectChars(0);
    setIncorrectChars(0);
    setTimeLeft(duration);
    setTestActive(false);
    setTestComplete(false);
    setWpm(0);
    setAccuracy(100);
    setWpmHistory([]);
    setOverlayVisible(true);
    setCoinsEarned(null);
    setIsSavingResult(false);
    setSaveFailed(false);
    setIsGuestResult(false);
    setLatestResultMeta(null);
    resultSavedRef.current = false;
    keystrokesRef.current = [];
    wordsTypedRef.current = [];
    testStartTimeRef.current = 0;
    isComposingRef.current = false;
    preCompositionInputRef.current = '';
  }, []);

  const startServerSession = useCallback(
    async (duration: DurationOption, language: string, shouldFocusInput = false) => {
      const requestId = ++sessionRequestIdRef.current;
      setIsLoadingWords(true);
      setWordPoolError(null);

      try {
        const response = await fetch('/api/typing-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            duration,
            language,
            theme: getStoredThemePreference()?.themeName || 'monkeytype-inspired',
          }),
        });

        if (requestId !== sessionRequestIdRef.current) {
          return;
        }

        const payload = await response.json();
        if (!response.ok || !Array.isArray(payload.wordList) || payload.wordList.length === 0) {
          testIdRef.current = null;
          setWordsToType([]);
          setWordStatus([]);
          setWordPoolError(
            typeof payload?.error === 'string'
              ? payload.error
              : 'Failed to load typing session. Please try again later.'
          );
          resetAllState(duration);
          return;
        }

        testIdRef.current = payload.sessionId;
        rankedWordsRef.current.set(language, payload.wordList);
        localStorage.setItem('currentTestId', payload.sessionId);
        initializeTest(payload.wordList, duration);

        if (shouldFocusInput && inputRef.current) {
          inputRef.current.focus();
        }
      } catch (error) {
        if (requestId !== sessionRequestIdRef.current) {
          return;
        }
        logger.error('Failed to initialize typing session:', error);
        testIdRef.current = null;
        setWordPoolError('Failed to load word pool. Please try again later.');
      } finally {
        if (requestId === sessionRequestIdRef.current) {
          setIsLoadingWords(false);
        }
      }
    },
    [initializeTest, resetAllState]
  );

  const loadPracticeWords = useCallback(
    async (
      config: TestCustomizationConfig,
      duration: DurationOption,
      language: string,
      shouldFocusInput = false
    ) => {
      const requestId = ++sessionRequestIdRef.current;
      testIdRef.current = null;
      setWordPoolError(null);

      if (config.mode === 'custom' || config.topic === 'programming') {
        const words = buildCustomizedWordList({ config, baseWords: [], duration });
        if (words.length === 0) {
          setWordsToType([]);
          setWordStatus([]);
          setWordPoolError('Add custom text to start practicing.');
          resetAllState(duration);
          setIsLoadingWords(false);
          return;
        }
        setIsLoadingWords(false);
        initializeTest(words, duration);
        if (shouldFocusInput && inputRef.current) {
          inputRef.current.focus();
        }
        return;
      }

      const cachedPool = wordPoolCacheRef.current.get(language);
      if (cachedPool && cachedPool.length > 0) {
        const words = buildCustomizedWordList({ config, baseWords: cachedPool, duration });
        setIsLoadingWords(false);
        initializeTest(words, duration);
        if (shouldFocusInput && inputRef.current) {
          inputRef.current.focus();
        }
        return;
      }

      setIsLoadingWords(true);
      try {
        const response = await fetch(`/api/word-pool?language=${encodeURIComponent(language)}`);
        if (requestId !== sessionRequestIdRef.current) {
          return;
        }
        let pool: string[] = [];
        if (response.ok) {
          const payload = await response.json();
          if (Array.isArray(payload?.words)) {
            pool = payload.words.filter((w: unknown): w is string => typeof w === 'string');
          }
        }
        if (pool.length === 0) {
          pool = rankedWordsRef.current.get(language) ?? [];
        } else {
          wordPoolCacheRef.current.set(language, pool);
        }

        const words = buildCustomizedWordList({ config, baseWords: pool, duration });
        if (words.length === 0) {
          setWordsToType([]);
          setWordStatus([]);
          setWordPoolError('Failed to load word pool. Please try again later.');
          resetAllState(duration);
          return;
        }

        initializeTest(words, duration);
        if (shouldFocusInput && inputRef.current) {
          inputRef.current.focus();
        }
      } catch (error) {
        if (requestId !== sessionRequestIdRef.current) {
          return;
        }
        const fallbackPool = rankedWordsRef.current.get(language) ?? [];
        if (fallbackPool.length > 0) {
          const words = buildCustomizedWordList({ config, baseWords: fallbackPool, duration });
          initializeTest(words, duration);
          if (shouldFocusInput && inputRef.current) {
            inputRef.current.focus();
          }
          return;
        }
        logger.error('Failed to load practice word pool:', error);
        setWordPoolError('Failed to load word pool. Please try again later.');
      } finally {
        if (requestId === sessionRequestIdRef.current) {
          setIsLoadingWords(false);
        }
      }
    },
    [initializeTest, resetAllState]
  );

  const persistCustomization = useCallback(
    (next: TestCustomizationConfig) => {
      try {
        localStorage.setItem(TEST_CUSTOMIZATION_STORAGE_KEY, JSON.stringify(next));
      } catch {
        return;
      }

      if (!supabase) {
        return;
      }

      void supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!data.session?.user) {
            return;
          }
          return fetch('/api/user/preferences', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ test: next }),
          });
        })
        .catch(() => {});
    },
    [supabase]
  );

  const handleCustomizationChange = useCallback(
    (next: TestCustomizationConfig) => {
      userMutatedCustomizationRef.current = true;
      const sanitized = sanitizeTestCustomization(next);
      setCustomization(sanitized);
      persistCustomization(sanitized);
    },
    [persistCustomization]
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const storedSettings = getStoredUserAppSettings();
    setAppSettings(storedSettings);
    if (!userMutatedLanguageRef.current && storedSettings.defaultLanguage !== 'en') {
      setSelectedLanguage(storedSettings.defaultLanguage);
    }

    const handleSettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<UserAppSettings>).detail;
      if (detail) {
        setAppSettings(sanitizeUserAppSettings(detail));
      }
    };
    window.addEventListener(USER_SETTINGS_EVENT, handleSettingsUpdated as EventListener);

    try {
      const stored = parseStoredTestCustomization(
        window.localStorage.getItem(TEST_CUSTOMIZATION_STORAGE_KEY)
      );
      if (JSON.stringify(stored) !== JSON.stringify(DEFAULT_TEST_CUSTOMIZATION)) {
        setCustomization(stored);
      }
    } catch {
      return () => {
        window.removeEventListener(USER_SETTINGS_EVENT, handleSettingsUpdated as EventListener);
      };
    }

    if (!supabase) {
      return () => {
        window.removeEventListener(USER_SETTINGS_EVENT, handleSettingsUpdated as EventListener);
      };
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
        if (cancelled || !payload?.persisted || testActiveRef.current) {
          return;
        }
        if (payload?.data?.settings) {
          const remoteSettings = saveUserAppSettings(
            sanitizeUserAppSettings(payload.data.settings)
          );
          setAppSettings(remoteSettings);
          if (!userMutatedLanguageRef.current && remoteSettings.defaultLanguage !== 'en') {
            setSelectedLanguage(remoteSettings.defaultLanguage);
          }
        }
        if (payload?.data?.test && !userMutatedCustomizationRef.current) {
          const remote = sanitizeTestCustomization(payload.data.test);
          try {
            window.localStorage.setItem(TEST_CUSTOMIZATION_STORAGE_KEY, JSON.stringify(remote));
          } catch {
            return;
          }
          setCustomization((prev) =>
            JSON.stringify(prev) === JSON.stringify(remote) ? prev : remote
          );
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener(USER_SETTINGS_EVENT, handleSettingsUpdated as EventListener);
    };
  }, [supabase]);

  useEffect(() => {
    if (isPracticeMode) {
      initialSessionPendingRef.current = false;
      prefetchedSessionRef.current = null;
      void loadPracticeWords(customization, selectedDuration, selectedLanguage);
      return;
    }

    if (initialSessionPendingRef.current && initialSession) {
      initialSessionPendingRef.current = false;
      localStorage.setItem('currentTestId', initialSession.sessionId);
      return;
    }

    prefetchedSessionRef.current = null;
    void startServerSession(selectedDuration, selectedLanguage);
  }, [
    isPracticeMode,
    customization,
    selectedDuration,
    selectedLanguage,
    initialSession,
    loadPracticeWords,
    startServerSession,
  ]);

  useEffect(() => {
    if (!testActive || isPracticeMode) {
      return;
    }

    if (
      isPrefetchedSessionUsable(
        prefetchedSessionRef.current,
        selectedDuration,
        selectedLanguage,
        Date.now()
      )
    ) {
      return;
    }

    const controller = new AbortController();
    void fetch('/api/typing-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        duration: selectedDuration,
        language: selectedLanguage,
        theme: getStoredThemePreference()?.themeName || 'monkeytype-inspired',
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const payload = await res.json();
        if (
          typeof payload?.sessionId === 'string' &&
          Array.isArray(payload?.wordList) &&
          payload.wordList.length > 0
        ) {
          prefetchedSessionRef.current = {
            sessionId: payload.sessionId,
            wordList: payload.wordList,
            duration: selectedDuration,
            language: selectedLanguage,
            serverStartTime:
              typeof payload.serverStartTime === 'number' ? payload.serverStartTime : Date.now(),
            fetchedAt: Date.now(),
          };
        }
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [testActive, isPracticeMode, selectedDuration, selectedLanguage]);

  const completeTestRef = useRef<() => Promise<void>>(async () => {});

  // Timer effect
  useEffect(() => {
    if (!testActive || customization.mode !== 'time') {
      return;
    }

    const interval = setInterval(() => {
      setTimeLeft((prevTime) => {
        const newTime = prevTime - 1;
        if (newTime <= 0) {
          clearInterval(interval);
          setTestActive(false);
          setTimeout(() => {
            void completeTestRef.current();
          }, 0);
          return 0;
        }
        return newTime;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [testActive, customization.mode]);

  // POST the already-computed result to the server. Shared by the initial
  // completion path and the manual retry button (TestResults) so a failed
  // save doesn't require redoing the whole test - it reuses the same refs.
  const submitResult = async () => {
    const testId = testIdRef.current;
    if (!testId) {
      logger.error('[TestID] No test ID found - cannot submit results');
      return;
    }

    if (!supabase) {
      setIsGuestResult(true);
      return;
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        setIsGuestResult(true);
        return;
      }
    } catch {
      setIsGuestResult(true);
      return;
    }

    setIsGuestResult(false);
    setIsSavingResult(true);
    setSaveFailed(false);

    try {
      const response = await fetch('/api/submit-result', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: testId,
          testId,
          keystrokes: keystrokesRef.current,
          wordsTyped: wordsTypedRef.current,
          expectedWords: wordsToTypeRef.current,
          duration: selectedDuration,
          startTime: testStartTimeRef.current,
          theme: getStoredThemePreference()?.themeName || 'monkeytype-inspired',
          language: selectedLanguage,
        }),
      });

      const result = await response.json();

      const applyServerData = (data: any) => {
        if (!data) {
          return;
        }

        if (typeof data.id === 'string' && typeof data.user_id === 'string') {
          setLatestResultMeta({
            id: data.id,
            userId: data.user_id,
            createdAt:
              typeof data.created_at === 'string' ? data.created_at : new Date().toISOString(),
          });
        }

        if (typeof data.wpm === 'number') {
          setWpm(data.wpm);
        }

        if (typeof data.accuracy === 'number') {
          setAccuracy(data.accuracy);
        }

        if (typeof data.coinsEarned === 'number') {
          setCoinsEarned(data.coinsEarned);
        }

        if (typeof data.totalCoins === 'number') {
          broadcastCoinsEvent(data.totalCoins);
        }
      };

      if (!response.ok) {
        // Handle unauthorized (not logged in) silently - this is expected behavior
        if (response.status === 401) {
          setIsGuestResult(true);
          return;
        }

        if (response.status === 409) {
          logger.warn('[TestID] Duplicate submission conflict detected:', testId);
        }

        logger.warn('Could not save result:', result.error);
        setSaveFailed(true);
        applyServerData(result.data);
      } else {
        applyServerData(result.data);

        // Clear the test ID from localStorage after successful submission
        localStorage.removeItem('currentTestId');
      }
    } catch (error) {
      // Network or other errors - log but don't break UX
      logger.warn('Error saving result:', error);
      setSaveFailed(true);
    } finally {
      setIsSavingResult(false);
    }
  };

  // Complete test and save results
  const completeTest = async () => {
    if (resultSavedRef.current) return;

    setTestActive(false);
    setTestComplete(true);

    if (customization.mode === 'time') {
      const stats = calculateStats(
        correctCharsRef.current,
        incorrectCharsRef.current,
        selectedDuration,
        0
      );
      setWpm(stats.wpm);
      setAccuracy(stats.accuracy);
      setCompletedDuration(selectedDuration);
      setCompletedElapsedMs(selectedDuration * 1000);
      setIsNewPersonalBest(
        !isPracticeMode && checkAndUpdateLocalPersonalBest(selectedDuration, stats.wpm)
      );
      setWpmHistory(
        buildWpmProgression(keystrokesRef.current, testStartTimeRef.current, selectedDuration)
      );
    } else {
      const elapsedMsExact =
        testStartTimeRef.current > 0 ? Math.max(1000, Date.now() - testStartTimeRef.current) : 1000;
      const elapsedExact = elapsedMsExact / 1000;
      const chartSeconds = Math.max(1, Math.round(elapsedExact));
      const stats = calculateElapsedStats(
        correctCharsRef.current,
        incorrectCharsRef.current,
        elapsedExact
      );
      setWpm(stats.wpm);
      setAccuracy(stats.accuracy);
      setCompletedDuration(chartSeconds);
      setCompletedElapsedMs(elapsedMsExact);
      setIsNewPersonalBest(false);
      setWpmHistory(
        buildWpmProgression(keystrokesRef.current, testStartTimeRef.current, chartSeconds)
      );
    }

    resultSavedRef.current = true;
    if (!isPracticeMode) {
      await submitResult();
    }
  };

  useEffect(() => {
    completeTestRef.current = completeTest;
  });

  // Manual retry after a failed save - reuses the same keystroke/word refs,
  // no need to redo the test.
  const handleRetrySave = () => {
    if (isSavingResult) return;
    void submitResult();
  };

  const focusTypingInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const markTypingPulse = useCallback(() => {
    setFocusDimmed(true);
    setIsCaretSteady(true);
    if (caretSteadyTimerRef.current !== null) {
      window.clearTimeout(caretSteadyTimerRef.current);
    }
    caretSteadyTimerRef.current = window.setTimeout(() => {
      setIsCaretSteady(false);
      caretSteadyTimerRef.current = null;
    }, 550);
  }, []);

  useEffect(() => {
    if (!testActive || testComplete) {
      setFocusDimmed(false);
      setIsCaretSteady(false);
      if (caretSteadyTimerRef.current !== null) {
        window.clearTimeout(caretSteadyTimerRef.current);
        caretSteadyTimerRef.current = null;
      }
      return;
    }

    const handleMouseMove = () => {
      setFocusDimmed(false);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [testActive, testComplete]);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    if (focusDimmed && testActive && !testComplete) {
      document.documentElement.dataset.typingFocus = 'true';
    } else {
      delete document.documentElement.dataset.typingFocus;
    }
    return () => {
      delete document.documentElement.dataset.typingFocus;
    };
  }, [focusDimmed, testActive, testComplete]);

  const commitTypingValue = (rawValue: string, previousValue: string) => {
    const normalizedValue = normalizeTypingInput(rawValue);
    const currentWord = normalizeTypingInput(wordsToType[currentWordIndex] ?? '');

    const isStarting = !testActive && !testComplete;
    if (isStarting) {
      setTestActive(true);
      setOverlayVisible(false);
      testStartTimeRef.current = Date.now();
      keystrokesRef.current = [];
      wordsTypedRef.current = [];
    }
    markTypingPulse();

    if (testActive || isStarting) {
      const committedKeystrokes = extractCommittedKeystrokes(
        previousValue,
        normalizedValue,
        currentWord,
        currentWordIndex,
        Date.now()
      );
      if (committedKeystrokes.length > 0) {
        keystrokesRef.current.push(...committedKeystrokes);
        if (appSettings.soundEnabled) {
          const last = committedKeystrokes[committedKeystrokes.length - 1];
          if (last) {
            playKeystrokeSound(last.isCorrect);
          }
        }
      }
    }

    if (normalizedValue.endsWith(' ')) {
      const typedWord = normalizedValue.trim();

      wordsTypedRef.current.push(typedWord);

      if (typedWord === currentWord) {
        setWordStatus((prev) => {
          const newStatus = [...prev];
          newStatus[currentWordIndex] = 'correct';
          return newStatus;
        });
        correctCharsRef.current += currentWord.length + 1;
        setCorrectChars(correctCharsRef.current);
      } else {
        setWordStatus((prev) => {
          const newStatus = [...prev];
          newStatus[currentWordIndex] = 'incorrect';
          return newStatus;
        });
        incorrectCharsRef.current += Math.abs(typedWord.length - currentWord.length) + 1;
        correctCharsRef.current += Math.min(typedWord.length, currentWord.length);
        setIncorrectChars(incorrectCharsRef.current);
        setCorrectChars(correctCharsRef.current);
      }

      setCurrentWordIndex((prev) => {
        const nextIndex = prev + 1;
        if (nextIndex >= wordsToTypeRef.current.length) {
          setTimeout(() => {
            void completeTestRef.current();
          }, 0);
        }
        return nextIndex;
      });
      setCurrentInput('');
      preCompositionInputRef.current = '';
    } else if (
      customization.mode !== 'time' &&
      currentWordIndex === wordsToType.length - 1 &&
      isFinalWordComplete(normalizedValue, currentWord)
    ) {
      wordsTypedRef.current.push(normalizedValue);
      setWordStatus((prev) => {
        const newStatus = [...prev];
        newStatus[currentWordIndex] = 'correct';
        return newStatus;
      });
      correctCharsRef.current += currentWord.length;
      setCorrectChars(correctCharsRef.current);
      setCurrentWordIndex(currentWordIndex + 1);
      setCurrentInput('');
      preCompositionInputRef.current = '';
      setTimeout(() => {
        void completeTestRef.current();
      }, 0);
    } else {
      setCurrentInput(normalizedValue);
    }
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
    preCompositionInputRef.current = currentInput;
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    if (isLoadingWords || wordPoolError || wordsToType.length === 0 || testComplete) {
      return;
    }
    const previousValue = preCompositionInputRef.current;
    preCompositionInputRef.current = '';
    commitTypingValue(e.currentTarget.value, previousValue);
  };

  // Handle input changes
  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLoadingWords || wordPoolError || wordsToType.length === 0) {
      return;
    }

    // Don't accept input if test is complete
    if (testComplete) {
      return;
    }

    const value = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    if (isComposingRef.current || nativeEvent?.isComposing) {
      if (!testActive && !testComplete) {
        setTestActive(true);
        setOverlayVisible(false);
        testStartTimeRef.current = Date.now();
        keystrokesRef.current = [];
        wordsTypedRef.current = [];
      }
      markTypingPulse();
      setCurrentInput(value);
      return;
    }

    commitTypingValue(value, currentInput);
  };

  // Reset test
  const handleReset = () => {
    if (isLoadingWords) {
      return;
    }

    if (isPracticeMode) {
      void loadPracticeWords(customization, selectedDuration, selectedLanguage, true);
      return;
    }

    const prefetched = prefetchedSessionRef.current;
    if (isPrefetchedSessionUsable(prefetched, selectedDuration, selectedLanguage, Date.now())) {
      prefetchedSessionRef.current = null;
      sessionRequestIdRef.current += 1;
      testIdRef.current = prefetched.sessionId;
      localStorage.setItem('currentTestId', prefetched.sessionId);
      setWordPoolError(null);
      initializeTest(prefetched.wordList, selectedDuration);
      inputRef.current?.focus();
      return;
    }

    void startServerSession(selectedDuration, selectedLanguage, true);
  };

  const handleResetRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleResetRef.current = handleReset;
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const onResetEvent = () => {
      handleResetRef.current();
    };

    window.addEventListener(RESET_TEST_EVENT, onResetEvent);
    return () => {
      window.removeEventListener(RESET_TEST_EVENT, onResetEvent);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleShortcutKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== 'Escape') {
        tabArmedAtRef.current = null;
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTypingFocused =
        target === inputRef.current ||
        target === containerRef.current ||
        Boolean(containerRef.current && target && containerRef.current.contains(target));
      const isInteractiveTarget = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.isContentEditable)
      );
      const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));

      const action = resolveTypingShortcutAction({
        key: e.key,
        nowMs: Date.now(),
        tabArmedAtMs: tabArmedAtRef.current,
        testActive,
        isTypingFocused,
        isInteractiveTarget,
        hasOpenDialog,
      });

      if (action === 'arm-restart') {
        tabArmedAtRef.current = Date.now();
        if ((isTypingFocused && testActive) || testComplete) {
          e.preventDefault();
        }
        return;
      }

      if (action === 'restart') {
        e.preventDefault();
        tabArmedAtRef.current = null;
        handleResetRef.current();
        return;
      }

      if (action === 'cancel') {
        e.preventDefault();
        tabArmedAtRef.current = null;
        handleResetRef.current();
      }
    };

    window.addEventListener('keydown', handleShortcutKeyDown);
    return () => {
      window.removeEventListener('keydown', handleShortcutKeyDown);
    };
  }, [testActive, testComplete]);

  // Change duration
  const handleDurationChange = (duration: DurationOption) => {
    if (customization.mode !== 'time') {
      handleCustomizationChange({ ...customization, mode: 'time' });
    }
    if (duration === selectedDuration) {
      return;
    }
    setSelectedDuration(duration);
    setTimeLeft(duration);
  };

  // Handle container click
  const handleContainerClick = () => {
    if (isLoadingWords || wordPoolError) {
      return;
    }

    setOverlayVisible(false);
    inputRef.current?.focus();
  };

  // Always focus hidden input when overlay is dismissed and test is not complete
  useEffect(() => {
    if (!testComplete && !overlayVisible && inputRef.current) {
      inputRef.current.focus();
    }
  }, [overlayVisible, testComplete]);

  useEffect(() => {
    if (!testActive && overlayVisible && !testComplete && !isLoadingWords && !wordPoolError) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.isComposing || e.key === 'Process' || e.ctrlKey || e.metaKey || e.altKey) {
          return;
        }
        if (
          e.key === 'Tab' ||
          e.key === 'Escape' ||
          e.key === 'Shift' ||
          e.key === 'Control' ||
          e.key === 'Alt' ||
          e.key === 'Meta' ||
          e.key === 'Enter' ||
          e.key.startsWith('Arrow') ||
          e.key.startsWith('F')
        ) {
          return;
        }
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.tagName === 'BUTTON' ||
            target.isContentEditable)
        ) {
          return;
        }
        if (e.key.length !== 1) {
          return;
        }
        setOverlayVisible(false);
        inputRef.current?.focus();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [testActive, overlayVisible, testComplete, isLoadingWords, wordPoolError]);

  const activeLanguageLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage)?.label || 'English';

  const handleToggleLanguage = () => {
    const idx = SUPPORTED_LANGUAGES.findIndex((l) => l.code === selectedLanguage);
    const nextIdx = (idx + 1) % SUPPORTED_LANGUAGES.length;
    const nextLanguage = SUPPORTED_LANGUAGES[nextIdx];
    if (nextLanguage) {
      userMutatedLanguageRef.current = true;
      setSelectedLanguage(nextLanguage.code);
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      {!testComplete && (
        <TestConfigBar
          config={customization}
          selectedDuration={selectedDuration}
          onDurationChange={handleDurationChange}
          selectedLanguage={selectedLanguage}
          languageLabel={activeLanguageLabel}
          onToggleLanguage={handleToggleLanguage}
          onReset={handleReset}
          onConfigApplied={focusTypingInput}
          disabled={isLoadingWords}
          onChange={handleCustomizationChange}
        />
      )}

      {/* Main Typing Area or Results */}
      {!testComplete ? (
        <div className="space-y-8 animate-fadeIn">
          <TestTimer
            timeLeft={timeLeft}
            mode={customization.mode}
            wordsCompleted={currentWordIndex}
            totalWords={wordsToType.length}
          />
          <WordsDisplay
            containerRef={containerRef}
            wordsToType={wordsToType}
            currentWordIndex={currentWordIndex}
            currentInput={currentInput}
            wordStatus={wordStatus}
            testActive={testActive}
            overlayVisible={overlayVisible}
            isLoadingWords={isLoadingWords}
            wordPoolError={wordPoolError}
            caretStyle={appSettings.caretStyle}
            fontSize={appSettings.fontSize}
            pauseCaretBlink={isCaretSteady}
            onContainerClick={handleContainerClick}
          />
          <HiddenInput
            inputRef={inputRef}
            currentInput={currentInput}
            isLoadingWords={isLoadingWords}
            wordPoolError={wordPoolError}
            onInputChange={handleInput}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
          <div className="wr-focus-dim flex flex-col items-center gap-2 pt-1 text-center">
            <p className="hidden sm:flex items-center justify-center gap-2 text-xs text-zinc-400">
              <span>
                <kbd className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Tab
                </kbd>{' '}
                +{' '}
                <kbd className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Enter
                </kbd>{' '}
                restart
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <kbd className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Esc
                </kbd>{' '}
                cancel
              </span>
            </p>
            <p className="sm:hidden rounded-lg border border-zinc-700/60 bg-zinc-800/40 px-3 py-1.5 text-xs text-zinc-400">
              Best on desktop. Tap the words above to type on mobile.
            </p>
          </div>
        </div>
      ) : (
        <TestResults
          wpm={wpm}
          accuracy={accuracy}
          correctChars={correctChars}
          incorrectChars={incorrectChars}
          duration={completedDuration}
          elapsedMs={completedElapsedMs}
          mode={customization.mode}
          isNewPersonalBest={isNewPersonalBest}
          wpmHistory={wpmHistory}
          coinsEarned={coinsEarned}
          isGuest={isGuestResult}
          isPracticeMode={isPracticeMode}
          practiceModeLabel={
            isPracticeMode ? formatPracticeModeSummary(customization, selectedDuration) : undefined
          }
          isSaving={isSavingResult}
          saveFailed={saveFailed}
          onRetrySave={handleRetrySave}
          latestResultId={latestResultMeta?.id || null}
          latestResultUserId={latestResultMeta?.userId || null}
          latestResultCreatedAt={latestResultMeta?.createdAt || null}
          onReset={handleReset}
        />
      )}
    </div>
  );
};

export default TypingTest;
