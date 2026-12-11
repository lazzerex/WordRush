ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.add_coins(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_coins(uuid, integer) TO service_role;

REVOKE EXECUTE ON FUNCTION public.increment_user_coins(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_user_coins(uuid, integer) TO service_role;

REVOKE EXECUTE ON FUNCTION public.log_admin_action(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_admin_action(uuid, text, text, uuid, jsonb) TO service_role;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_chat_messages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_chat_messages() TO service_role;

REVOKE EXECUTE ON FUNCTION public.insert_validated_typing_result(uuid, integer, numeric, integer, integer, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insert_validated_typing_result(uuid, integer, numeric, integer, integer, integer, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.enqueue_ranked_match(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_ranked_match(uuid, integer, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.finalize_ranked_match(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_ranked_match(uuid) TO authenticated, service_role;

ALTER FUNCTION public.add_coins(uuid, integer) SET search_path = public;
ALTER FUNCTION public.log_admin_action(uuid, text, text, uuid, jsonb) SET search_path = public;
ALTER FUNCTION public.cleanup_expired_chat_messages() SET search_path = public;
ALTER FUNCTION public.enqueue_ranked_match(uuid, integer, integer) SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;

DROP POLICY IF EXISTS "System can insert admin logs" ON public.admin_logs;
CREATE POLICY "Service role can insert admin logs"
  ON public.admin_logs
  FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can insert own results" ON public.typing_results;

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND is_admin IS NOT DISTINCT FROM (SELECT p.is_admin FROM public.profiles p WHERE p.id = auth.uid())
    AND coins IS NOT DISTINCT FROM (SELECT p.coins FROM public.profiles p WHERE p.id = auth.uid())
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'typing_results_wpm_check'
      AND conrelid = 'public.typing_results'::regclass
  ) THEN
    ALTER TABLE public.typing_results
      ADD CONSTRAINT typing_results_wpm_check
      CHECK (wpm >= 0 AND wpm <= 300) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'typing_results_accuracy_check'
      AND conrelid = 'public.typing_results'::regclass
  ) THEN
    ALTER TABLE public.typing_results
      ADD CONSTRAINT typing_results_accuracy_check
      CHECK (accuracy >= 0 AND accuracy <= 100) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'typing_results_duration_check'
      AND conrelid = 'public.typing_results'::regclass
  ) THEN
    ALTER TABLE public.typing_results
      ADD CONSTRAINT typing_results_duration_check
      CHECK (duration IN (15, 30, 60, 120)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'typing_results_chars_check'
      AND conrelid = 'public.typing_results'::regclass
  ) THEN
    ALTER TABLE public.typing_results
      ADD CONSTRAINT typing_results_chars_check
      CHECK (correct_chars >= 0 AND incorrect_chars >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_coins_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_coins_check
      CHECK (coins >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_elo_rating_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_elo_rating_check
      CHECK (elo_rating >= 0) NOT VALID;
  END IF;
END $$;

ALTER TABLE public.typing_results VALIDATE CONSTRAINT typing_results_wpm_check;
ALTER TABLE public.typing_results VALIDATE CONSTRAINT typing_results_accuracy_check;
ALTER TABLE public.typing_results VALIDATE CONSTRAINT typing_results_duration_check;
ALTER TABLE public.typing_results VALIDATE CONSTRAINT typing_results_chars_check;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_coins_check;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_elo_rating_check;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH profile_agg AS (
    SELECT
      COUNT(*)::integer AS total_users,
      COALESCE(SUM(COALESCE(coins, 0)), 0)::bigint AS total_coins_distributed
    FROM public.profiles
  ),
  result_agg AS (
    SELECT
      COUNT(*)::integer AS total_tests,
      COUNT(*) FILTER (WHERE created_at >= date_trunc('day', NOW()))::integer AS tests_today,
      COUNT(DISTINCT user_id) FILTER (WHERE created_at >= date_trunc('day', NOW()))::integer AS active_users_today,
      COALESCE(ROUND(AVG(wpm)::numeric, 1), 0)::double precision AS average_wpm
    FROM public.typing_results
  ),
  top_players AS (
    SELECT
      p.id,
      COALESCE(p.username, 'Unknown') AS username,
      COALESCE(p.email, '') AS email,
      COALESCE(p.coins, 0)::integer AS coins,
      COALESCE(r.total_tests, 0)::integer AS total_tests,
      COALESCE(r.best_wpm, 0)::integer AS best_wpm
    FROM public.profiles p
    LEFT JOIN LATERAL (
      SELECT
        COUNT(*)::integer AS total_tests,
        COALESCE(MAX(tr.wpm), 0)::integer AS best_wpm
      FROM public.typing_results tr
      WHERE tr.user_id = p.id
    ) r ON true
    ORDER BY COALESCE(p.coins, 0) DESC
    LIMIT 10
  )
  SELECT jsonb_build_object(
    'totalUsers', (SELECT total_users FROM profile_agg),
    'totalTests', (SELECT total_tests FROM result_agg),
    'totalCoinsDistributed', (SELECT total_coins_distributed FROM profile_agg),
    'activeUsersToday', (SELECT active_users_today FROM result_agg),
    'testsToday', (SELECT tests_today FROM result_agg),
    'averageWpm', (SELECT average_wpm FROM result_agg),
    'topPlayers', COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', tp.id,
            'username', tp.username,
            'email', tp.email,
            'totalTests', tp.total_tests,
            'bestWpm', tp.best_wpm,
            'coins', tp.coins
          )
          ORDER BY tp.coins DESC, tp.username ASC
        )
        FROM top_players tp
      ),
      '[]'::jsonb
    )
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO service_role;
