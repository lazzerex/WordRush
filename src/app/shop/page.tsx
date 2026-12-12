import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import type { Theme } from '@/types/database';
import ShopClient, { type ShopThemeWithOwnership } from './ShopClient';

export const dynamic = 'force-dynamic';

export default async function ShopPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: profile }, { data: allThemes }, { data: userThemes }] = await Promise.all([
    supabase.from('profiles').select('coins').eq('id', user.id).maybeSingle(),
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

  return <ShopClient initialThemes={initialThemes} initialCoins={profile?.coins ?? 0} />;
}
