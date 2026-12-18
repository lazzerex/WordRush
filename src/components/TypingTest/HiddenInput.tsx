/**
 * HiddenInput Component
 * Hidden input field that captures user typing
 */

import React from 'react';

interface HiddenInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  currentInput: string;
  isLoadingWords: boolean;
  wordPoolError: string | null;
  onInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCompositionStart?: (e: React.CompositionEvent<HTMLInputElement>) => void;
  onCompositionEnd?: (e: React.CompositionEvent<HTMLInputElement>) => void;
}

export const HiddenInput: React.FC<HiddenInputProps> = ({
  inputRef,
  currentInput,
  isLoadingWords,
  wordPoolError,
  onInputChange,
  onCompositionStart,
  onCompositionEnd,
}) => {
  return (
    <input
      ref={inputRef}
      type="text"
      value={currentInput}
      onChange={onInputChange}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      className="sr-only"
      aria-label="Typing test input"
      autoFocus
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck="false"
      disabled={isLoadingWords || !!wordPoolError}
    />
  );
};
