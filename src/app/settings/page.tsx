import type { Metadata } from 'next';
import SettingsClient from './SettingsClient';

export const metadata: Metadata = {
  title: 'Settings',
  description:
    'Customize typing sound effects, caret style, font size, reduced motion, and default language on WordRush.',
};

export default function SettingsPage() {
  return <SettingsClient />;
}
