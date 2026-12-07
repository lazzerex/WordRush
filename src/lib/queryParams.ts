export function parsePositiveInt(raw: string | null, fallback: number, max: number = 100): number {
  const parsed = Number.parseInt(raw || '', 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.min(parsed, max);
}

export function sanitizeSearchFilter(raw: string): string {
  return raw
    .replace(/[,()%_*\\]/g, '')
    .trim()
    .slice(0, 100);
}
