/**
 * Word Component
 * Renders a single word with character-by-character coloring
 */

import React from 'react';
import type { CaretStyle } from '@/lib/userSettings';
import type { WordStatus } from './types';

interface WordProps {
  word: string;
  index: number;
  currentWordIndex: number;
  currentInput: string;
  wordStatus: WordStatus;
  caretStyle?: CaretStyle;
  pauseCaretBlink?: boolean;
}

const WordComponent: React.FC<WordProps> = ({
  word,
  index,
  currentWordIndex,
  currentInput,
  wordStatus,
  caretStyle = 'line',
  pauseCaretBlink = false,
}) => {
  const isCurrentWord = index === currentWordIndex;
  const isPastWord = index < currentWordIndex;
  const normalizedWord = word.normalize('NFC');
  const normalizedInput = currentInput.normalize('NFC');

  const baseWidthCh = Math.max(normalizedWord.length, 1);
  const displayWidthCh = isCurrentWord
    ? Math.max(baseWidthCh, Math.max(normalizedInput.length, 1))
    : baseWidthCh;
  const cursorPositionCh = isCurrentWord ? Math.min(normalizedInput.length, displayWidthCh) : 0;

  return (
    <span
      className={`relative inline-block whitespace-nowrap align-top transition-colors duration-150 ${
        isPastWord ? 'opacity-75' : 'opacity-100'
      } font-mono roboto-mono font-medium`}
      style={{
        width: `${displayWidthCh}ch`,
        marginRight: '1.5rem',
      }}
    >
      {isCurrentWord ? (
        <>
          {normalizedWord.split('').map((char, charIndex) => {
            const typedChar = normalizedInput[charIndex];
            let className = 'wr-text-tertiary transition-colors duration-150';

            if (typedChar !== undefined) {
              className = typedChar === char ? 'wr-text-primary' : 'text-red-400';
            }

            return (
              <span key={charIndex} className={className}>
                {char}
              </span>
            );
          })}

          {normalizedInput.length > normalizedWord.length && (
            <span className="text-red-400 underline decoration-red-400/70 underline-offset-4">
              {normalizedInput.slice(normalizedWord.length)}
            </span>
          )}

          {caretStyle === 'line' && (
            <span
              className={`pointer-events-none absolute left-0 top-1/2 w-[2px] h-[1.3em] bg-yellow-400 rounded wr-caret ${
                pauseCaretBlink ? '' : 'animate-caret'
              }`}
              style={{
                transform: `translate3d(calc(${cursorPositionCh}ch - 1px), -50%, 0)`,
              }}
            />
          )}
          {caretStyle === 'block' && (
            <span
              className={`pointer-events-none absolute left-0 top-1/2 w-[1ch] h-[1.3em] bg-yellow-400/35 border border-yellow-400 rounded-sm wr-caret ${
                pauseCaretBlink ? '' : 'animate-caret'
              }`}
              style={{
                transform: `translate3d(${cursorPositionCh}ch, -50%, 0)`,
              }}
            />
          )}
          {caretStyle === 'underline' && (
            <span
              className={`pointer-events-none absolute left-0 bottom-0 w-[1ch] h-[3px] bg-yellow-400 rounded wr-caret ${
                pauseCaretBlink ? '' : 'animate-caret'
              }`}
              style={{
                transform: `translate3d(${cursorPositionCh}ch, 0, 0)`,
              }}
            />
          )}
        </>
      ) : isPastWord ? (
        <span
          className={`transition-colors duration-150 ${wordStatus === 'correct' ? 'text-green-400' : 'text-red-400'} font-medium`}
        >
          {word}
        </span>
      ) : (
        <span className="wr-text-tertiary transition-colors duration-150 font-medium">{word}</span>
      )}
    </span>
  );
};

const areWordPropsEqual = (prev: WordProps, next: WordProps): boolean => {
  const prevIsCurrent = prev.index === prev.currentWordIndex;
  const nextIsCurrent = next.index === next.currentWordIndex;
  const prevIsPast = prev.index < prev.currentWordIndex;
  const nextIsPast = next.index < next.currentWordIndex;

  if (
    prev.word !== next.word ||
    prev.index !== next.index ||
    prevIsCurrent !== nextIsCurrent ||
    prevIsPast !== nextIsPast ||
    prev.wordStatus !== next.wordStatus ||
    prev.caretStyle !== next.caretStyle ||
    prev.pauseCaretBlink !== next.pauseCaretBlink
  ) {
    return false;
  }

  return nextIsCurrent ? prev.currentInput === next.currentInput : true;
};

export const Word = React.memo(WordComponent, areWordPropsEqual);
