'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';

import type { WpmBucket } from './TypingTest/types';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

interface StatsChartProps {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  duration: number;
  wpmHistory?: WpmBucket[];
}

const StatsTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const point = payload[0]?.payload as WpmBucket | undefined;
    return (
      <div className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 shadow-lg">
        {point && <p className="text-zinc-400 text-xs tabular-nums">{point.time}s</p>}
        <p className="text-yellow-400 text-sm font-medium tabular-nums">{payload[0].value} WPM</p>
        {point && (
          <p className="text-zinc-400 text-xs tabular-nums">
            raw {point.raw} · errors {point.errors}
          </p>
        )}
      </div>
    );
  }
  return null;
};

const StatsChart: React.FC<StatsChartProps> = ({
  wpm,
  accuracy,
  correctChars,
  incorrectChars,
  duration,
  wpmHistory,
}) => {
  const [mounted, setMounted] = useState(false);
  const { value: animatedWpm } = useAnimatedNumber(wpm, 420, 0);
  const { value: animatedAccuracy } = useAnimatedNumber(accuracy, 420, 0);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Calculate stats
  const totalChars = correctChars + incorrectChars;
  const rawWpm = Math.round(totalChars / 5 / (duration / 60));
  const consistency = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 0;

  const wpmProgressionData = useMemo(() => {
    if (wpmHistory && wpmHistory.length > 0) {
      return wpmHistory;
    }

    return [
      { time: 1, wpm: 0, raw: 0, errors: 0 },
      { time: Math.max(1, duration), wpm: 0, raw: 0, errors: 0 },
    ];
  }, [wpmHistory, duration]);

  // Custom tooltip for the chart
  return (
    <div
      className={`max-w-5xl mx-auto transition-opacity duration-300 ${mounted ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-4">
        <div className="bg-zinc-800/50 rounded-xl p-4 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs uppercase tracking-wider mb-1">wpm</div>
          <div className="text-4xl sm:text-5xl font-bold text-yellow-500 leading-none mb-2 tabular-nums">
            {Math.round(animatedWpm)}
          </div>
          <div className="text-zinc-400 text-xs">
            {wpm >= 100
              ? 'Expert'
              : wpm >= 80
                ? 'Advanced'
                : wpm >= 60
                  ? 'Intermediate'
                  : wpm >= 40
                    ? 'Beginner'
                    : 'Novice'}
          </div>
        </div>

        <div className="bg-zinc-800/50 rounded-xl p-4 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs uppercase tracking-wider mb-1">acc</div>
          <div className="text-3xl sm:text-4xl font-bold text-green-400 leading-none mb-2 tabular-nums">
            {Math.round(animatedAccuracy)}%
          </div>
          <div className="text-zinc-400 text-xs">
            {accuracy >= 95
              ? 'Excellent'
              : accuracy >= 90
                ? 'Great'
                : accuracy >= 80
                  ? 'Good'
                  : 'Fair'}
          </div>
        </div>

        <div className="bg-zinc-800/50 rounded-xl p-4 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs uppercase tracking-wider mb-1">test type</div>
          <div className="text-xl font-semibold text-zinc-200 mb-1 tabular-nums">
            time {duration}s
          </div>
          <div className="text-zinc-400 text-xs">standard</div>
        </div>

        <div className="bg-zinc-800/50 rounded-xl p-4 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs uppercase tracking-wider mb-1">raw</div>
          <div className="text-xl font-semibold text-zinc-200 mb-1 tabular-nums">{rawWpm}</div>
          <div className="text-zinc-400 text-xs mt-2 tabular-nums">
            <span className="text-green-400">{correctChars}</span>
            <span className="text-zinc-500">/</span>
            <span className="text-red-400">{incorrectChars}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-5">
        <div className="bg-zinc-800/50 rounded-xl p-3 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs mb-1">characters</div>
          <div className="text-yellow-500 font-semibold tabular-nums">
            {correctChars}/{incorrectChars}
          </div>
        </div>

        <div className="bg-zinc-800/50 rounded-xl p-3 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs mb-1">consistency</div>
          <div className="text-yellow-500 font-semibold tabular-nums">{consistency}%</div>
        </div>

        <div className="bg-zinc-800/50 rounded-xl p-3 border border-zinc-700/50">
          <div className="text-zinc-400 text-xs mb-1">time</div>
          <div className="text-yellow-500 font-semibold tabular-nums">{duration}s</div>
        </div>
      </div>

      <div className="bg-zinc-800/50 rounded-xl p-5 border border-zinc-700/50">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-zinc-200">Speed Progression</h3>
          <div className="text-xs text-zinc-400">Per-second WPM</div>
        </div>

        {/* Chart */}
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={wpmProgressionData}>
              <defs>
                <linearGradient id="wpmGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-accent-primary)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--color-accent-primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="time"
                stroke="var(--color-text-tertiary)"
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border-strong)' }}
                domain={[1, duration]}
                type="number"
                tickCount={Math.min(6, Math.max(3, Math.floor(duration / 3)))}
                label={{
                  value: 'seconds',
                  position: 'insideBottomRight',
                  offset: -5,
                  fill: 'var(--color-text-secondary)',
                  fontSize: 11,
                }}
              />
              <YAxis
                stroke="var(--color-text-tertiary)"
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border-strong)' }}
                label={{
                  value: 'WPM',
                  angle: -90,
                  position: 'insideLeft',
                  fill: 'var(--color-text-secondary)',
                  fontSize: 11,
                }}
              />
              <Tooltip content={<StatsTooltip />} />
              <ReferenceLine
                y={wpm}
                stroke="var(--color-text-tertiary)"
                strokeDasharray="3 3"
                label={{
                  value: `avg: ${wpm}`,
                  position: 'right',
                  fill: 'var(--color-text-secondary)',
                  fontSize: 12,
                }}
              />
              <Area
                type="monotone"
                dataKey="wpm"
                stroke="var(--color-accent-primary)"
                strokeWidth={2}
                fill="url(#wpmGradient)"
                animationDuration={1000}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default StatsChart;
