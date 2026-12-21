'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  buildUtcHeatmapDateKeys,
  formatUtcDate,
  formatUtcMonthShort,
  getLatestResultUtcDateKey,
  getUtcDayOfWeek,
  getUtcMonthIndex,
  toUtcDateKey,
} from '@/lib/dateFormat';
import type { TypingResult } from '@/types/database';

interface ActivityHeatmapProps {
  results: TypingResult[];
}

interface DayData {
  date: string;
  count: number;
  tests: TypingResult[];
}

const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({ results }) => {
  const initialAnchorKey = useMemo(() => getLatestResultUtcDateKey(results), [results]);
  const [anchorDateKey, setAnchorDateKey] = useState(initialAnchorKey);

  useEffect(() => {
    const todayKey = toUtcDateKey(new Date());
    if (todayKey) {
      setAnchorDateKey(todayKey);
    }
  }, []);

  const heatmapData = useMemo(() => {
    const dateKeys = buildUtcHeatmapDateKeys(anchorDateKey);
    const dateMap = new Map<string, DayData>();

    dateKeys.forEach((dateStr) => {
      dateMap.set(dateStr, { date: dateStr, count: 0, tests: [] });
    });

    results.forEach((result) => {
      const dateStr = toUtcDateKey(result.created_at);
      const dayData = dateMap.get(dateStr);
      if (dayData) {
        dayData.count++;
        dayData.tests.push(result);
      }
    });

    return Array.from(dateMap.values());
  }, [anchorDateKey, results]);

  const weeks = useMemo(() => {
    const weeksArray: DayData[][] = [];
    let currentWeek: DayData[] = [];

    heatmapData.forEach((day, index) => {
      const dayOfWeek = getUtcDayOfWeek(day.date);

      if (index === 0) {
        for (let i = 0; i < dayOfWeek; i++) {
          currentWeek.push({ date: '', count: 0, tests: [] });
        }
      }

      currentWeek.push(day);

      if (dayOfWeek === 6) {
        weeksArray.push(currentWeek);
        currentWeek = [];
      }
    });

    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        currentWeek.push({ date: '', count: 0, tests: [] });
      }
      weeksArray.push(currentWeek);
    }

    return weeksArray;
  }, [heatmapData]);

  const getColorIntensity = (count: number) => {
    if (count === 0) return 'bg-zinc-800/70';
    if (count === 1) return 'bg-yellow-500/25';
    if (count === 2) return 'bg-yellow-500/50';
    if (count === 3) return 'bg-yellow-500/75';
    if (count >= 4) return 'bg-yellow-500';
    return 'bg-zinc-800/70';
  };

  const months = useMemo(() => {
    const monthsArray: { name: string; startWeek: number }[] = [];
    let currentMonth = -1;

    weeks.forEach((week, weekIndex) => {
      week.forEach((day) => {
        if (day.date) {
          const month = getUtcMonthIndex(day.date);

          if (month !== currentMonth) {
            currentMonth = month;
            const prev = monthsArray[monthsArray.length - 1];
            if (!prev || weekIndex - prev.startWeek >= 3) {
              monthsArray.push({
                name: formatUtcMonthShort(day.date),
                startWeek: weekIndex,
              });
            }
          }
        }
      });
    });

    return monthsArray;
  }, [weeks]);

  const totalTests = results.length;
  const maxStreak = useMemo(() => {
    let currentStreak = 0;
    let maxStreak = 0;

    heatmapData.forEach((day) => {
      if (day.count > 0) {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 0;
      }
    });

    return maxStreak;
  }, [heatmapData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-6 text-sm tabular-nums">
          <div className="text-zinc-400">
            <span className="text-zinc-100 font-semibold">{totalTests}</span> tests in the last year
          </div>
          <div className="text-zinc-400">
            <span className="text-zinc-100 font-semibold">{maxStreak}</span> day streak
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>Less</span>
          <div className="flex gap-1" aria-hidden="true">
            <div className="w-3 h-3 rounded-sm bg-zinc-800/70" />
            <div className="w-3 h-3 rounded-sm bg-yellow-500/25" />
            <div className="w-3 h-3 rounded-sm bg-yellow-500/50" />
            <div className="w-3 h-3 rounded-sm bg-yellow-500/75" />
            <div className="w-3 h-3 rounded-sm bg-yellow-500" />
          </div>
          <span>More</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="inline-block">
          <div className="relative h-4 mb-1.5 ml-8">
            {months.map((month, index) => (
              <span
                key={`${month.name}-${index}`}
                className="absolute top-0 text-xs text-zinc-400"
                style={{ left: `${month.startWeek * 13}px` }}
              >
                {month.name}
              </span>
            ))}
          </div>

          <div className="flex gap-[3px]">
            <div className="flex flex-col gap-[3px] text-[10px] leading-[10px] text-zinc-400 pr-2 w-8">
              <div className="h-[10px]" />
              <div className="h-[10px]">mon</div>
              <div className="h-[10px]" />
              <div className="h-[10px]">wed</div>
              <div className="h-[10px]" />
              <div className="h-[10px]">fri</div>
              <div className="h-[10px]" />
            </div>

            {weeks.map((week, weekIndex) => (
              <div key={weekIndex} className="flex flex-col gap-[3px]">
                {week.map((day, dayIndex) => (
                  <div
                    key={dayIndex}
                    className={`w-[10px] h-[10px] rounded-sm transition-colors duration-150 hover:ring-1 hover:ring-yellow-400 ${
                      day.date ? getColorIntensity(day.count) : 'bg-transparent'
                    }`}
                    title={
                      day.date && day.count > 0
                        ? `${day.count} test${day.count > 1 ? 's' : ''} on ${formatUtcDate(day.date, 'short')}`
                        : day.date
                          ? `No tests on ${formatUtcDate(day.date, 'short')}`
                          : ''
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ActivityHeatmap;
