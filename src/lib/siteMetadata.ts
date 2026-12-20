import type { Metadata } from 'next';

const DEFAULT_SITE_URL = 'https://wordrush-io.vercel.app';

export const SITE_NAME = 'WordRush';
export const DEFAULT_DESCRIPTION =
  'Competitive typing speed test with live leaderboards, ranked 1v1 multiplayer matches, customizable practice modes, and Vietnamese IME support.';

export function getSiteUrl(rawUrl: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  const candidate = (rawUrl ?? '').trim();
  if (!candidate) {
    return DEFAULT_SITE_URL;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
    return DEFAULT_SITE_URL;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function buildPageMetadata(params: {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  const { title, description, path, noIndex = false } = params;
  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title: `${title} — ${SITE_NAME}`,
      description,
      url: path,
      siteName: SITE_NAME,
      type: 'website',
      images: [
        {
          url: '/wordrush-large.png',
          width: 512,
          height: 512,
          alt: `${SITE_NAME} logo`,
        },
      ],
    },
    twitter: {
      card: 'summary',
      title: `${title} — ${SITE_NAME}`,
      description,
      images: ['/wordrush-large.png'],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}
