/**
 * Word Component
 * Renders a single word with character-by-character coloring
 */

import React from 'react';
import type { WordStatus } from './types';

interface WordProps {
  word: string;
  index: number;
  currentWordIndex: number;
  currentInput: string;
  wordStatus: WordStatus;
}

const WordComponent: React.FC<WordProps> = ({
  word,
  index,
  currentWordIndex,
  currentInput,
  wordStatus,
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
            let highlightClass = '';

            if (typedChar !== undefined) {
              className = typedChar === char ? 'wr-text-primary' : 'text-red-400';
            } else if (charIndex === normalizedInput.length) {
              highlightClass = 'bg-zinc-700/70 rounded-sm outline outline-1 outline-zinc-600/60';
            }

            return (
              <span key={charIndex} className={`${className} ${highlightClass}`}>
                {char}
              </span>
            );
          })}

          {normalizedInput.length > normalizedWord.length && (
            <span className="text-red-400 animate-shake">
              {normalizedInput.slice(normalizedWord.length)}
            </span>
          )}

          <span
            className="pointer-events-none absolute w-[2px] h-[1.3em] bg-yellow-400 rounded animate-caret"
            style={{
              left: `calc(${cursorPositionCh}ch)`,
              top: '50%',
              transform: 'translate(-1px, -50%)',
            }}
          />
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
    prev.wordStatus !== next.wordStatus
  ) {
    return false;
  }

  return nextIsCurrent ? prev.currentInput === next.currentInput : true;
};

export const Word = React.memo(WordComponent, areWordPropsEqual);
