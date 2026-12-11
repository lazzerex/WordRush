CREATE OR REPLACE FUNCTION public.purchase_theme(p_user_id uuid, p_theme_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_current_coins integer;
  v_remaining_coins integer;
  v_theme_name text;
  v_theme_price integer;
  v_is_default boolean;
BEGIN
  SELECT COALESCE(coins, 0)
  INTO v_current_coins
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  SELECT display_name, price, COALESCE(is_default, false)
  INTO v_theme_name, v_theme_price, v_is_default
  FROM public.themes
  WHERE id = p_theme_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'THEME_NOT_FOUND';
  END IF;

  IF v_is_default OR EXISTS (
    SELECT 1
    FROM public.user_themes
    WHERE user_id = p_user_id
      AND theme_id = p_theme_id
  ) THEN
    RAISE EXCEPTION 'ALREADY_OWNED';
  END IF;

  IF v_current_coins < v_theme_price THEN
    RAISE EXCEPTION 'INSUFFICIENT_COINS';
  END IF;

  UPDATE public.profiles
  SET coins = v_current_coins - v_theme_price,
      updated_at = NOW()
  WHERE id = p_user_id
  RETURNING coins INTO v_remaining_coins;

  INSERT INTO public.user_themes (user_id, theme_id)
  VALUES (p_user_id, p_theme_id);

  RETURN jsonb_build_object(
    'themeId', p_theme_id,
    'themeName', v_theme_name,
    'price', v_theme_price,
    'remainingCoins', v_remaining_coins
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.purchase_theme(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_theme(uuid, uuid) TO service_role;

DROP POLICY IF EXISTS "Users can insert their own themes" ON public.user_themes;
DROP POLICY IF EXISTS "Users can delete their own themes" ON public.user_themes;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_themes FROM anon, authenticated;

DROP POLICY IF EXISTS "Users can insert their own settings" ON public.user_settings;
DROP POLICY IF EXISTS "Users can update their own settings" ON public.user_settings;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_settings FROM anon, authenticated;
