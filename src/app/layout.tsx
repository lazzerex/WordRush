import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import './globals.css';
import ThemeInitializer from '@/components/ThemeInitializer';
import GlobalLoadingOverlay from '@/components/GlobalLoadingOverlay';
import ClientRoot from '@/components/ClientRoot';
import Navigation from '@/components/Navigation';
import OfflineBanner from '@/components/OfflineBanner';
import CookieNotice from '@/components/CookieNotice';
import WebVitalsReporter from '@/components/WebVitalsReporter';
import ChatBox from '@/components/ChatBoxLazy';
import { DEFAULT_DESCRIPTION, SITE_NAME, getSiteUrl } from '@/lib/siteMetadata';

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-inter',
});
const interVietnamese = localFont({
  src: './fonts/inter-vietnamese.woff2',
  weight: '100 900',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-inter-vi',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});
const robotoMono = localFont({
  src: './fonts/roboto-mono-latin.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-roboto-mono',
});
const robotoMonoVietnamese = localFont({
  src: './fonts/roboto-mono-vietnamese.woff2',
  weight: '400 700',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-roboto-mono-vi',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: `${SITE_NAME} — Competitive Typing Test`,
    template: `%s — ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    title: `${SITE_NAME} — Competitive Typing Test`,
    description: DEFAULT_DESCRIPTION,
    url: '/',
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
    title: `${SITE_NAME} — Competitive Typing Test`,
    description: DEFAULT_DESCRIPTION,
    images: ['/wordrush-large.png'],
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading headers() opts this layout into dynamic rendering, which is
  // required for Next.js to apply the per-request CSP nonce (see middleware.ts)
  // to the inline scripts it generates.
  await headers();

  return (
    <html lang="en">
      <head>
        <link rel="icon" type="image/png" href="/wordrush-large.png" />
      </head>
      <body
        className={`${inter.variable} ${interVietnamese.variable} ${robotoMono.variable} ${robotoMonoVietnamese.variable}`}
      >
        <ClientRoot>
          <ThemeInitializer />
          <WebVitalsReporter />
          <GlobalLoadingOverlay />
          <Navigation />
          <OfflineBanner />
          {children}
          <CookieNotice />
          <ChatBox />
        </ClientRoot>
      </body>
    </html>
  );
}
