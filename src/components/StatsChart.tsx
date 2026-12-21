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
import { Sparkles } from 'lucide-react';
import {
  calculateRawWpm,
  calculateWpmConsistency,
  formatResultModeLabel,
} from './TypingTest/helpers';
import type { WpmBucket } from './TypingTest/types';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

interface StatsChartProps {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  duration: number;
  elapsedMs?: number;
  mode?: 'time' | 'words' | 'custom';
  isPracticeMode?: boolean;
  practiceModeLabel?: string;
  isNewPersonalBest?: boolean;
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
  elapsedMs,
  mode = 'time',
  isPracticeMode = false,
  practiceModeLabel,
  isNewPersonalBest = false,
  wpmHistory,
}) => {
  const [mounted, setMounted] = useState(false);
  const { value: animatedWpm } = useAnimatedNumber(wpm, 420, 0);
  const { value: animatedAccuracy } = useAnimatedNumber(accuracy, 420, 0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const effectiveElapsedMs =
    typeof elapsedMs === 'number' && elapsedMs > 0 ? elapsedMs : Math.max(1, duration) * 1000;
  const rawWpm = calculateRawWpm(correctChars, incorrectChars, effectiveElapsedMs, wpm);
  const consistency = calculateWpmConsistency(wpmHistory, accuracy);
  const modeLabel = formatResultModeLabel({
    mode,
    duration,
    isPracticeMode,
    practiceModeLabel,
  });

  const wpmProgressionData = useMemo(() => {
    if (wpmHistory && wpmHistory.length > 0) {
      return wpmHistory;
    }

    return [
      { time: 1, wpm: 0, raw: 0, errors: 0 },
      { time: Math.max(1, duration), wpm: 0, raw: 0, errors: 0 },
    ];
  }, [wpmHistory, duration]);

  return (
    <div
      className={`space-y-4 transition-opacity duration-300 ${mounted ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-zinc-800/80">
          <div className="flex flex-wrap items-baseline gap-6 sm:gap-8">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  WPM
                </span>
                {isNewPersonalBest && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-yellow-500/15 border border-yellow-500/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-yellow-400">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    New best
                  </span>
                )}
              </div>
              <div className="text-4xl sm:text-5xl font-bold text-yellow-500 leading-none tabular-nums">
                {Math.round(animatedWpm)}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1">
                ACC
              </div>
              <div className="text-3xl sm:text-4xl font-bold text-green-400 leading-none tabular-nums">
                {Math.round(animatedAccuracy)}%
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">Mode</div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-200">{modeLabel}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3.5 tabular-nums">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">Raw</div>
            <div className="mt-0.5 text-lg font-semibold text-zinc-100">{rawWpm}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">Consistency</div>
            <div className="mt-0.5 text-lg font-semibold text-zinc-100">{consistency}%</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">Chars</div>
            <div className="mt-0.5 text-lg font-semibold">
              <span className="text-green-400">{correctChars}</span>
              <span className="text-zinc-500">/</span>
              <span className="text-red-400">{incorrectChars}</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">Time</div>
            <div className="mt-0.5 text-lg font-semibold text-zinc-100">{duration}s</div>
          </div>
        </div>
      </div>

      <div className="bg-zinc-900/50 rounded-xl p-4 border border-zinc-700/60">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Speed Progression
          </h3>
          <div className="text-xs text-zinc-400">Per-second WPM</div>
        </div>

        <div className="h-40 sm:h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={wpmProgressionData}
              margin={{ top: 8, right: 20, left: 4, bottom: 18 }}
            >
              <defs>
                <linearGradient id="wpmGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-accent-primary)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--color-accent-primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="time"
                stroke="var(--color-text-tertiary)"
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border-strong)' }}
                domain={[1, Math.max(1, duration)]}
                type="number"
                tickCount={Math.min(6, Math.max(3, Math.floor(duration / 3)))}
                label={{
                  value: 'seconds',
                  position: 'insideBottomRight',
                  offset: -10,
                  fill: 'var(--color-text-secondary)',
                  fontSize: 11,
                }}
              />
              <YAxis
                width={38}
                stroke="var(--color-text-tertiary)"
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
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
                  value: `avg ${wpm}`,
                  position: 'insideTopRight',
                  fill: 'var(--color-text-secondary)',
                  fontSize: 11,
                }}
              />
              <Area
                type="monotone"
                dataKey="wpm"
                stroke="var(--color-accent-primary)"
                strokeWidth={2}
                fill="url(#wpmGradient)"
                animationDuration={700}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default StatsChart;
