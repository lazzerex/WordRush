import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/siteMetadata';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/', '/account', '/auth/', '/reset-password', '/api-docs'],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
