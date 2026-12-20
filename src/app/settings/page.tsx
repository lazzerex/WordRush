import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/siteMetadata';
import SettingsClient from './SettingsClient';

export const metadata: Metadata = buildPageMetadata({
  title: 'Settings',
  description:
    'Customize typing sound effects, caret style, font size, reduced motion, and default language on WordRush.',
  path: '/settings',
});

export default function SettingsPage() {
  return <SettingsClient />;
}
