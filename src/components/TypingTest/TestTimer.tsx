/**
 * TestTimer Component
 * Displays the countdown timer
 */

import React from 'react';
import type { TestMode } from '@/lib/testCustomization';

interface TestTimerProps {
  timeLeft: number;
  mode?: TestMode;
  wordsCompleted?: number;
  totalWords?: number;
}

export const TestTimer: React.FC<TestTimerProps> = ({
  timeLeft,
  mode = 'time',
  wordsCompleted = 0,
  totalWords = 0,
}) => {
  if (mode !== 'time') {
    return (
      <div className="text-center">
        <div className="text-5xl sm:text-6xl font-bold tracking-tight tabular-nums text-yellow-500 wr-accent">
          {wordsCompleted}
          <span className="text-zinc-500 text-3xl sm:text-4xl font-semibold"> / {totalWords}</span>
        </div>
        <div className="text-sm text-zinc-400 wr-text-secondary mt-2">words completed</div>
      </div>
    );
  }

  return (
    <div className="text-center">
      <div
        className={`text-5xl sm:text-6xl font-bold tracking-tight tabular-nums transition-colors duration-150 ${
          timeLeft <= 10 ? 'text-red-400' : 'text-yellow-500 wr-accent'
        }`}
      >
        {timeLeft}
      </div>
      <div className="text-sm text-zinc-400 wr-text-secondary mt-2">seconds remaining</div>
    </div>
  );
};
