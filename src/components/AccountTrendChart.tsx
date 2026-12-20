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
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(161, 161, 170, 0.16)" />
          <XAxis
            dataKey="label"
            stroke="#a1a1aa"
            tick={{ fill: '#a1a1aa', fontSize: 11 }}
            tickLine={false}
          />
          <YAxis
            yAxisId="wpm"
            stroke="#e5a345"
            tick={{ fill: '#a1a1aa', fontSize: 11 }}
            tickLine={false}
          />
          <YAxis
            yAxisId="accuracy"
            orientation="right"
            domain={[0, 100]}
            stroke="#22c55e"
            tick={{ fill: '#a1a1aa', fontSize: 11 }}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#18181b',
              borderColor: '#3f3f46',
              borderRadius: '0.5rem',
              fontSize: '0.75rem',
              color: '#e4e4e7',
            }}
          />
          <Line
            yAxisId="wpm"
            type="monotone"
            dataKey="wpm"
            name="WPM"
            stroke="#e5a345"
            strokeWidth={2}
            dot={{ r: 3, fill: '#e5a345' }}
            activeDot={{ r: 5 }}
          />
          <Line
            yAxisId="accuracy"
            type="monotone"
            dataKey="accuracy"
            name="Accuracy (%)"
            stroke="#22c55e"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
