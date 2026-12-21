import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { buildPageMetadata } from '@/lib/siteMetadata';
import type { Theme } from '@/types/database';
import ShopClient, { type ShopThemeWithOwnership } from './ShopClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Theme Shop',
  description: 'Unlock custom color themes with WRCoins earned from typing tests.',
  path: '/shop',
  noIndex: true,
});

export default async function ShopPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: profile }, { data: settings }, { data: allThemes }, { data: userThemes }] =
    await Promise.all([
      supabase.from('profiles').select('coins').eq('id', user.id).maybeSingle(),
      supabase.from('user_settings').select('active_theme_id').eq('user_id', user.id).maybeSingle(),
      supabase.from('themes').select('*').order('price', { ascending: true }),
      supabase.from('user_themes').select('theme_id').eq('user_id', user.id),
    ]);

  const purchasedThemeIds = new Set((userThemes ?? []).map((ut) => ut.theme_id));
  const initialThemes: ShopThemeWithOwnership[] = ((allThemes as Theme[] | null) ?? []).map(
    (theme) => ({
      ...theme,
      owned: Boolean(theme.is_default) || purchasedThemeIds.has(theme.id),
    })
  );

  return (
    <ShopClient
      initialThemes={initialThemes}
      initialCoins={profile?.coins ?? 0}
      initialActiveThemeId={settings?.active_theme_id ?? null}
    />
  );
}
