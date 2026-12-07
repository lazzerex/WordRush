import { describe, expect, it } from 'vitest';
import { getSafeRedirectPath } from './redirect';

describe('getSafeRedirectPath', () => {
  it('returns fallback for missing or empty inputs', () => {
    expect(getSafeRedirectPath(null)).toBe('/account');
    expect(getSafeRedirectPath(undefined)).toBe('/account');
    expect(getSafeRedirectPath('')).toBe('/account');
    expect(getSafeRedirectPath('', '/')).toBe('/');
  });

  it('allows relative paths with query strings and hashes', () => {
    expect(getSafeRedirectPath('/')).toBe('/');
    expect(getSafeRedirectPath('/shop')).toBe('/shop');
    expect(getSafeRedirectPath('/leaderboard?duration=60#top')).toBe(
      '/leaderboard?duration=60#top'
    );
  });

  it.each([
    'https://evil.example',
    'http://evil.example/account',
    '//evil.example',
    '//evil.example/path',
    '/\\evil.example',
    'javascript:alert(1)',
    '/\t/evil.example',
    '/\n/evil.example',
    'account',
  ])('rejects unsafe redirect %s', (unsafe) => {
    expect(getSafeRedirectPath(unsafe)).toBe('/account');
  });
});
