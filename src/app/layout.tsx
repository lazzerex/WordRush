import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import './globals.css';
import ThemeInitializer from '@/components/ThemeInitializer';
import GlobalLoadingOverlay from '@/components/GlobalLoadingOverlay';
import ClientRoot from '@/components/ClientRoot';
import Navigation from '@/components/Navigation';
import ChatBox from '@/components/ChatBoxLazy';

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-inter',
});
const robotoMono = localFont({
  src: './fonts/roboto-mono-latin.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-roboto-mono',
});

export const metadata: Metadata = {
  title: 'WordRush',
  description: 'A sleek and interactive typing test app',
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
      <body className={`${inter.className} ${inter.variable} ${robotoMono.variable}`}>
        <ClientRoot>
          <ThemeInitializer />
          <GlobalLoadingOverlay />
          <Navigation />
          {children}
          <ChatBox />
        </ClientRoot>
      </body>
    </html>
  );
}
