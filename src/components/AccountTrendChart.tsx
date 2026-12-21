'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PerformanceTrendPoint } from '@/lib/accountStats';

interface AccountTrendChartProps {
  points: PerformanceTrendPoint[];
}

export default function AccountTrendChart({ points }: AccountTrendChartProps) {
  if (points.length < 2) {
    return (
      <p className="py-8 text-center text-sm text-zinc-400">
        Complete at least 2 tests to see your WPM and accuracy trend chart.
      </p>
    );
  }

  return (
    <div className="h-64 w-full" aria-label="Historical WPM and accuracy trend chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="color-mix(in srgb, var(--color-text-secondary) 16%, transparent)"
          />
          <XAxis
            dataKey="label"
            stroke="var(--color-text-secondary)"
            tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
            tickLine={false}
          />
          <YAxis
            yAxisId="wpm"
            stroke="var(--color-accent-primary)"
            tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
            tickLine={false}
          />
          <YAxis
            yAxisId="accuracy"
            orientation="right"
            domain={[0, 100]}
            stroke="var(--color-success)"
            tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--color-bg-secondary)',
              borderColor: 'var(--color-border-strong)',
              borderRadius: '0.5rem',
              fontSize: '0.75rem',
              color: 'var(--color-text-primary)',
            }}
          />
          <Line
            yAxisId="wpm"
            type="monotone"
            dataKey="wpm"
            name="WPM"
            stroke="var(--color-accent-primary)"
            strokeWidth={2}
            dot={{ r: 3, fill: 'var(--color-accent-primary)' }}
            activeDot={{ r: 5 }}
          />
          <Line
            yAxisId="accuracy"
            type="monotone"
            dataKey="accuracy"
            name="Accuracy (%)"
            stroke="var(--color-success)"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
