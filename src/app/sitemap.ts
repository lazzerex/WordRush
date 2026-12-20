import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/siteMetadata';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  const routes: Array<{
    path: string;
    priority: number;
    changeFrequency: 'daily' | 'weekly' | 'monthly';
  }> = [
    { path: '/', priority: 1, changeFrequency: 'daily' },
    { path: '/leaderboard', priority: 0.9, changeFrequency: 'daily' },
    { path: '/multiplayer', priority: 0.8, changeFrequency: 'daily' },
    { path: '/settings', priority: 0.6, changeFrequency: 'monthly' },
    { path: '/privacy', priority: 0.5, changeFrequency: 'monthly' },
    { path: '/login', priority: 0.4, changeFrequency: 'monthly' },
    { path: '/register', priority: 0.4, changeFrequency: 'monthly' },
  ];

  return routes.map((route) => ({
    url: `${siteUrl}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
