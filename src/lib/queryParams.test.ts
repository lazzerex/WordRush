import { describe, expect, it } from 'vitest';
import { parsePositiveInt, sanitizeSearchFilter } from './queryParams';

describe('parsePositiveInt', () => {
  it('returns fallback for null, NaN, zero, and negative values', () => {
    expect(parsePositiveInt(null, 20)).toBe(20);
    expect(parsePositiveInt('abc', 20)).toBe(20);
    expect(parsePositiveInt('0', 20)).toBe(20);
    expect(parsePositiveInt('-5', 20)).toBe(20);
  });

  it('clamps to max', () => {
    expect(parsePositiveInt('5000', 20, 100)).toBe(100);
    expect(parsePositiveInt('25', 20, 100)).toBe(25);
  });
});

describe('sanitizeSearchFilter', () => {
  it('strips PostgREST filter control characters and wildcards while keeping emails searchable', () => {
    expect(sanitizeSearchFilter('alice,is_admin.eq.true')).toBe('aliceisadmin.eq.true');
    expect(sanitizeSearchFilter('  bob@example.com  ')).toBe('bob@example.com');
    expect(sanitizeSearchFilter('a'.repeat(150))).toHaveLength(100);
  });
});
