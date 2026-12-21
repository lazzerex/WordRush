/**
 * WordsDisplay Component
 * Shows a three-line viewport that advances line-by-line without scrollbars.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { getTypingFontSizeClass, type CaretStyle, type TypingFontSize } from '@/lib/userSettings';
import { Word } from './Word';
import type { WordStatus } from './types';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface WordsDisplayProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  wordsToType: string[];
  currentWordIndex: number;
  currentInput: string;
  wordStatus: WordStatus[];
  testActive: boolean;
  overlayVisible: boolean;
  isLoadingWords: boolean;
  wordPoolError: string | null;
  caretStyle?: CaretStyle;
  fontSize?: TypingFontSize;
  pauseCaretBlink?: boolean;
  onContainerClick: () => void;
}

export const WordsDisplay: React.FC<WordsDisplayProps> = ({
  containerRef,
  wordsToType,
  currentWordIndex,
  currentInput,
  wordStatus,
  testActive,
  overlayVisible,
  isLoadingWords,
  wordPoolError,
  caretStyle = 'line',
  fontSize = 'md',
  pauseCaretBlink = false,
  onContainerClick,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const wordsContainerRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [lineHeightPx, setLineHeightPx] = useState<number>(64);
  const [wordLineMap, setWordLineMap] = useState<number[]>([]);

  const measureLines = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      setWordLineMap([]);
      return;
    }

    let resolvedLineHeight = lineHeightPx;

    if (typeof window !== 'undefined') {
      const computed = parseFloat(window.getComputedStyle(viewport).lineHeight);
      if (Number.isFinite(computed) && computed > 0) {
        resolvedLineHeight = computed;
        if (computed !== lineHeightPx) {
          setLineHeightPx(computed);
        }
      }
    }

    const firstWord = wordRefs.current.find((word) => word !== null);
    if (!firstWord) {
      setWordLineMap([]);
      return;
    }

    const baseTop = firstWord.offsetTop;
    const nextMap = wordRefs.current.slice(0, wordsToType.length).map((word) => {
      if (!word) {
        return 0;
      }
      const relativeTop = word.offsetTop - baseTop;
      return Math.round(relativeTop / resolvedLineHeight);
    });

    setWordLineMap((prev) => {
      if (prev.length === nextMap.length && prev.every((value, idx) => value === nextMap[idx])) {
        return prev;
      }
      return nextMap;
    });
  }, [lineHeightPx, wordsToType.length]);

  useIsomorphicLayoutEffect(() => {
    measureLines();
  }, [measureLines, wordsToType, fontSize]);

  useEffect(() => {
    if (!viewportRef.current || typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(() => {
      measureLines();
    });

    observer.observe(viewportRef.current);

    return () => observer.disconnect();
  }, [measureLines]);

  const fallbackLineIndex =
    wordLineMap.length > 0
      ? (wordLineMap[Math.min(currentWordIndex, wordLineMap.length - 1)] ?? 0)
      : 0;
  const currentLineIndex = wordLineMap[currentWordIndex] ?? fallbackLineIndex;
  const hiddenLineCount = Math.max(0, currentLineIndex - 1);
  const translateY = hiddenLineCount * lineHeightPx;

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className={`bg-zinc-800/40 border rounded-xl p-6 sm:p-10 min-h-[240px] sm:min-h-[280px] cursor-text transition-colors duration-150 ${
          !testActive ? 'border-zinc-700/70 hover:border-yellow-500/40' : 'border-yellow-500/60'
        }`}
        onClick={onContainerClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onContainerClick();
          }
        }}
        tabIndex={0}
      >
        <div
          ref={viewportRef}
          className={`${getTypingFontSizeClass(fontSize)} leading-relaxed font-mono roboto-mono font-medium tracking-wide overflow-hidden relative`}
          style={{
            height: `${lineHeightPx * 3}px`,
            lineHeight: `${lineHeightPx}px`,
          }}
        >
          {isLoadingWords ? (
            <div className="h-full flex items-center justify-center text-zinc-400 text-lg animate-pulse">
              Loading word pool...
            </div>
          ) : wordPoolError ? (
            <div
              role="alert"
              className="h-full flex items-center justify-center text-red-400 text-base sm:text-lg text-center px-4 sm:px-8"
            >
              {wordPoolError}
            </div>
          ) : (
            <div
              ref={wordsContainerRef}
              className={`relative transition-[transform,opacity] duration-150 ease-out ${
                !testActive && overlayVisible ? 'opacity-60' : 'opacity-100'
              }`}
              style={{ transform: `translateY(-${translateY}px)` }}
            >
              {wordsToType.map((word, index) => (
                <span
                  key={index}
                  ref={(el) => {
                    wordRefs.current[index] = el;
                  }}
                >
                  <Word
                    word={word}
                    index={index}
                    currentWordIndex={currentWordIndex}
                    currentInput={currentInput}
                    wordStatus={wordStatus[index] ?? 'pending'}
                    caretStyle={caretStyle}
                    pauseCaretBlink={pauseCaretBlink}
                  />
                </span>
              ))}
            </div>
          )}
        </div>

        {!testActive && overlayVisible && !isLoadingWords && !wordPoolError && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-zinc-900/95 border border-yellow-500/40 rounded-xl px-5 py-2.5 shadow-lg">
              <div className="flex items-center gap-2.5 text-yellow-400">
                <Keyboard className="w-4 h-4" aria-hidden="true" />
                <span className="text-sm sm:text-base font-medium">Start typing</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
