'use client';

import { useState } from 'react';
import { Code2, FileText, Globe, Hash, RotateCcw, Sparkles } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { DURATION_OPTIONS } from '@/constants/testConfig';
import {
  MAX_CUSTOM_TEXT_CHARS,
  MAX_CUSTOM_WORDS,
  WORD_COUNT_OPTIONS,
  WORD_RANGE_OPTIONS,
  isRankedTestConfig,
  parseCustomTextWords,
  type TestCustomizationConfig,
  type TestMode,
  type WordCountOption,
  type WordRangeOption,
} from '@/lib/testCustomization';
import type { DurationOption } from './types';

interface TestConfigBarProps {
  config: TestCustomizationConfig;
  selectedDuration?: DurationOption;
  onDurationChange?: (duration: DurationOption) => void;
  selectedLanguage?: string;
  languageLabel?: string;
  onToggleLanguage?: () => void;
  onReset?: () => void;
  onConfigApplied?: () => void;
  disabled?: boolean;
  onChange: (next: TestCustomizationConfig) => void;
}

const MODE_LABELS: Record<TestMode, string> = {
  time: 'Time',
  words: 'Words',
  custom: 'Custom',
};

const RANGE_LABELS: Record<WordRangeOption, string> = {
  all: 'All words',
  top200: 'Top 200',
  top1000: 'Top 1000',
};

export function TestConfigBar({
  config,
  selectedDuration = 30,
  onDurationChange,
  selectedLanguage = 'en',
  languageLabel = 'English',
  onToggleLanguage,
  onReset,
  onConfigApplied,
  disabled = false,
  onChange,
}: TestConfigBarProps) {
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [draftCustomText, setDraftCustomText] = useState(config.customText);
  const [customError, setCustomError] = useState<string | null>(null);

  const ranked = isRankedTestConfig(config);
  const draftWordCount = parseCustomTextWords(draftCustomText).length;

  const finishPointerAction = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 0) {
      event.currentTarget.blur();
      onConfigApplied?.();
    }
  };

  const openCustomModal = () => {
    setDraftCustomText(config.customText);
    setCustomError(null);
    setCustomModalOpen(true);
  };

  const handleModeSelect = (mode: TestMode, event: React.MouseEvent<HTMLButtonElement>) => {
    if (mode === 'custom' && parseCustomTextWords(config.customText).length === 0) {
      openCustomModal();
      return;
    }
    onChange({ ...config, mode });
    finishPointerAction(event);
  };

  const handleWordCountSelect = (
    wordCount: WordCountOption,
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    onChange({ ...config, mode: 'words', wordCount });
    finishPointerAction(event);
  };

  const handleCycleWordRange = (event: React.MouseEvent<HTMLButtonElement>) => {
    const idx = WORD_RANGE_OPTIONS.indexOf(config.wordRange);
    const nextRange = WORD_RANGE_OPTIONS[(idx + 1) % WORD_RANGE_OPTIONS.length] ?? 'all';
    onChange({ ...config, wordRange: nextRange });
    finishPointerAction(event);
  };

  const handleApplyCustomText = (e: React.FormEvent) => {
    e.preventDefault();
    const words = parseCustomTextWords(draftCustomText);
    if (words.length === 0) {
      setCustomError('Enter at least one word for your custom text.');
      return;
    }
    onChange({
      ...config,
      mode: 'custom',
      customText: draftCustomText.trim().slice(0, MAX_CUSTOM_TEXT_CHARS),
    });
    setCustomError(null);
    setCustomModalOpen(false);
    onConfigApplied?.();
  };

  const pillClass = (active: boolean) =>
    `rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 disabled:opacity-50 ${
      active
        ? 'bg-zinc-900 text-yellow-400 border border-yellow-500/40 wr-accent'
        : 'text-zinc-300 hover:bg-zinc-900/60 hover:text-zinc-100 border border-transparent'
    }`;

  return (
    <div className="wr-focus-dim flex flex-col items-center gap-2 mb-6">
      <div
        role="toolbar"
        aria-label="Test customization"
        className="inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-zinc-700/70 bg-zinc-800/60 px-2 py-1.5 wr-surface wr-border"
      >
        <div className="inline-flex items-center gap-1">
          {(['time', 'words', 'custom'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={disabled}
              aria-pressed={config.mode === mode}
              onClick={(event) => handleModeSelect(mode, event)}
              className={pillClass(config.mode === mode)}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>

        {config.mode === 'time' && onDurationChange && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <div className="inline-flex items-center gap-1">
              {DURATION_OPTIONS.map((duration) => (
                <button
                  key={duration}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selectedDuration === duration}
                  aria-label={`${duration}s duration`}
                  onClick={(event) => {
                    onDurationChange(duration);
                    finishPointerAction(event);
                  }}
                  className={`${pillClass(selectedDuration === duration)} tabular-nums`}
                >
                  {duration}s
                </button>
              ))}
            </div>
          </>
        )}

        {config.mode === 'words' && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <div className="inline-flex items-center gap-1">
              {WORD_COUNT_OPTIONS.map((count) => (
                <button
                  key={count}
                  type="button"
                  disabled={disabled}
                  aria-pressed={config.wordCount === count}
                  aria-label={`${count} words`}
                  onClick={(event) => handleWordCountSelect(count, event)}
                  className={`${pillClass(config.wordCount === count)} tabular-nums`}
                >
                  {count}
                </button>
              ))}
            </div>
          </>
        )}

        {config.mode === 'custom' && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <button
              type="button"
              disabled={disabled}
              onClick={openCustomModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/70 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit text</span>
            </button>
          </>
        )}

        {config.mode !== 'custom' && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <div className="inline-flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={config.punctuation}
                onClick={(event) => {
                  onChange({ ...config, punctuation: !config.punctuation });
                  finishPointerAction(event);
                }}
                className={`${pillClass(config.punctuation)} inline-flex items-center gap-1`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Punctuation</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={config.numbers}
                onClick={(event) => {
                  onChange({ ...config, numbers: !config.numbers });
                  finishPointerAction(event);
                }}
                className={`${pillClass(config.numbers)} inline-flex items-center gap-1`}
              >
                <Hash className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Numbers</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={config.topic === 'programming'}
                onClick={(event) => {
                  onChange({
                    ...config,
                    topic: config.topic === 'programming' ? 'common' : 'programming',
                  });
                  finishPointerAction(event);
                }}
                className={`${pillClass(config.topic === 'programming')} inline-flex items-center gap-1`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Code</span>
              </button>
              {config.topic === 'common' && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleCycleWordRange}
                  aria-label={`Word range: ${RANGE_LABELS[config.wordRange]}. Click to switch.`}
                  className={pillClass(config.wordRange !== 'all')}
                >
                  {RANGE_LABELS[config.wordRange]}
                </button>
              )}
            </div>
          </>
        )}

        {(onToggleLanguage || onReset) && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <div className="inline-flex items-center gap-1">
              {onToggleLanguage && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(event) => {
                    onToggleLanguage();
                    finishPointerAction(event);
                  }}
                  aria-label={`Language: ${languageLabel}`}
                  title={`Switch language (${languageLabel})`}
                  className={`${pillClass(false)} inline-flex items-center gap-1`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{selectedLanguage === 'vi' ? 'Tiếng Việt' : 'English'}</span>
                </button>
              )}
              {onReset && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(event) => {
                    onReset();
                    finishPointerAction(event);
                  }}
                  aria-label="Reset test"
                  title="Reset test"
                  className={`${pillClass(false)} inline-flex items-center justify-center`}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </>
        )}

        {!ranked && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-zinc-700/70" />
            <span
              title="Custom settings run in practice mode and are not submitted to the leaderboard."
              className="rounded-md border border-yellow-500/30 bg-yellow-500/10 px-2 py-0.5 text-[11px] font-medium text-yellow-300"
            >
              Practice
            </span>
          </>
        )}
      </div>

      <Modal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        title="Custom typing text"
        description={`Paste or type up to ${MAX_CUSTOM_WORDS} words to practice. Custom runs are not ranked on the leaderboard.`}
        maxWidthClassName="max-w-lg"
      >
        <form onSubmit={handleApplyCustomText} className="space-y-4">
          {customError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {customError}
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="custom-typing-text" className="block text-sm font-medium text-zinc-200">
              Practice text
            </label>
            <textarea
              id="custom-typing-text"
              rows={5}
              maxLength={MAX_CUSTOM_TEXT_CHARS}
              value={draftCustomText}
              onChange={(e) => {
                setDraftCustomText(e.target.value);
                if (customError) {
                  setCustomError(null);
                }
              }}
              placeholder="Paste any paragraph, code snippet, or vocabulary list…"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950/80 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-yellow-500 transition-colors duration-150"
            />
            <p className="text-xs text-zinc-400 tabular-nums">
              {draftWordCount} / {MAX_CUSTOM_WORDS} words
            </p>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCustomModalOpen(false)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors duration-150 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-yellow-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors duration-150 hover:bg-yellow-400 wr-accent-bg"
            >
              Use custom text
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
