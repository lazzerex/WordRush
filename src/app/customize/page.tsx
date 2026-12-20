import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { buildPageMetadata } from '@/lib/siteMetadata';
import type { Theme } from '@/types/database';
import CustomizeClient, { type CustomizeThemeWithOwnership } from './CustomizeClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Customize Themes',
  description: 'Switch between your unlocked WordRush color themes.',
  path: '/customize',
  noIndex: true,
});

export default async function CustomizePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: settings }, { data: allThemes }, { data: userThemes }] = await Promise.all([
    supabase.from('user_settings').select('active_theme_id').eq('user_id', user.id).maybeSingle(),
    supabase.from('themes').select('*').order('price', { ascending: true }),
    supabase.from('user_themes').select('theme_id').eq('user_id', user.id),
  ]);

  const purchasedThemeIds = new Set((userThemes ?? []).map((ut) => ut.theme_id));
  const initialThemes: CustomizeThemeWithOwnership[] = ((allThemes as Theme[] | null) ?? []).map(
    (theme) => ({
      ...theme,
      owned: Boolean(theme.is_default) || purchasedThemeIds.has(theme.id),
    })
  );

  return (
    <CustomizeClient
      initialThemes={initialThemes}
      initialActiveThemeId={settings?.active_theme_id ?? null}
    />
  );
}
