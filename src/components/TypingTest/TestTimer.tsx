/**
 * TestTimer Component
 * Displays the countdown timer
 */

import React from 'react';

interface TestTimerProps {
  timeLeft: number;
}

export const TestTimer: React.FC<TestTimerProps> = ({ timeLeft }) => {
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
