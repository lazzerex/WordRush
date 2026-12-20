import { describe, expect, it } from 'vitest';
import { buildPageMetadata, getSiteUrl } from './siteMetadata';

describe('siteMetadata', () => {
  it('normalizes valid site URLs and falls back cleanly on missing or invalid values', () => {
    expect(getSiteUrl('https://wordrush.example.com/some/path')).toBe(
      'https://wordrush.example.com'
    );
    expect(getSiteUrl('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(getSiteUrl('')).toBe('https://wordrush-io.vercel.app');
    expect(getSiteUrl('javascript:alert(1)')).toBe('https://wordrush-io.vercel.app');
    expect(getSiteUrl('not-a-url')).toBe('https://wordrush-io.vercel.app');
  });

  it('builds consistent OpenGraph, Twitter, canonical, and noIndex metadata', () => {
    const publicMeta = buildPageMetadata({
      title: 'Leaderboard',
      description: 'Live top typing speeds',
      path: '/leaderboard',
    });
    expect(publicMeta.title).toBe('Leaderboard');
    expect(publicMeta.alternates?.canonical).toBe('/leaderboard');
    expect(publicMeta.openGraph?.title).toBe('Leaderboard — WordRush');
    expect(publicMeta.twitter?.title).toBe('Leaderboard — WordRush');
    expect(publicMeta.robots).toBeUndefined();

    const privateMeta = buildPageMetadata({
      title: 'Account',
      description: 'Personal profile',
      path: '/account',
      noIndex: true,
    });
    expect(privateMeta.robots).toEqual({ index: false, follow: false });
  });
});
