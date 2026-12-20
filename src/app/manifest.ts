import type { MetadataRoute } from 'next';
import { DEFAULT_DESCRIPTION, SITE_NAME } from '@/lib/siteMetadata';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} — Competitive Typing Test`,
    short_name: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    start_url: '/',
    display: 'standalone',
    background_color: '#1a1a1d',
    theme_color: '#e5a345',
    icons: [
      {
        src: '/wordrush-large.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
