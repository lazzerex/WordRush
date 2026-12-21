const utcShortDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const utcLongDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

const utcDateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const utcMonthShortFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
});

function parseDate(input: string | Date): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseUtcDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toUtcDateKey(input: string | Date): string {
  const date = parseDate(input);
  if (!date) {
    return '';
  }
  return date.toISOString().slice(0, 10);
}

export function formatUtcDate(input: string | Date, style: 'short' | 'long' = 'short'): string {
  const date =
    typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
      ? parseUtcDateKey(input)
      : parseDate(input);
  if (!date) {
    return '';
  }
  return style === 'long' ? utcLongDateFormatter.format(date) : utcShortDateFormatter.format(date);
}

export function formatUtcDateTime(input: string | Date): string {
  const date = parseDate(input);
  if (!date) {
    return '';
  }
  return `${utcDateTimeFormatter.format(date)} UTC`;
}

export function formatDateTimeHydrationSafe(
  input: string | Date,
  isClientMounted: boolean
): string {
  const date = parseDate(input);
  if (!date) {
    return '';
  }
  if (!isClientMounted) {
    return formatUtcDateTime(date);
  }
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeOrUtcDate(input: string | Date, nowMs?: number | null): string {
  const date = parseDate(input);
  if (!date) {
    return '';
  }
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    return formatUtcDate(date, 'short');
  }
  const diffMs = Math.max(0, nowMs - date.getTime());
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatUtcDate(date, 'short');
}

export function getUtcDayOfWeek(dateKey: string): number {
  const date = parseUtcDateKey(dateKey);
  return date ? date.getUTCDay() : 0;
}

export function getUtcMonthIndex(dateKey: string): number {
  const date = parseUtcDateKey(dateKey);
  return date ? date.getUTCMonth() : -1;
}

export function formatUtcMonthShort(dateKey: string): string {
  const date = parseUtcDateKey(dateKey);
  return date ? utcMonthShortFormatter.format(date).toLowerCase() : '';
}

export function buildUtcHeatmapDateKeys(anchorDateKey: string): string[] {
  const endDate = parseUtcDateKey(anchorDateKey);
  if (!endDate) {
    return [];
  }
  const startDate = new Date(
    Date.UTC(endDate.getUTCFullYear() - 1, endDate.getUTCMonth(), endDate.getUTCDate())
  );
  const keys: string[] = [];
  const cursor = new Date(startDate.getTime());
  while (cursor.getTime() <= endDate.getTime()) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

export function getLatestResultUtcDateKey(
  results: Array<{ created_at: string }>,
  fallbackDateKey = '2026-01-01'
): string {
  let latest = '';
  for (const result of results) {
    const key = toUtcDateKey(result.created_at);
    if (key && key > latest) {
      latest = key;
    }
  }
  return latest || fallbackDateKey;
}
