ALTER TABLE public.multiplayer_match_players
  ADD COLUMN IF NOT EXISTS last_seen_at timestamp with time zone NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_multiplayer_match_players_last_seen
  ON public.multiplayer_match_players (match_id, last_seen_at);

CREATE OR REPLACE FUNCTION public.sweep_stale_multiplayer_match(
  p_match_id uuid,
  p_stale_seconds integer DEFAULT 20
)
RETURNS TABLE (
  player_id uuid,
  old_elo integer,
  new_elo integer,
  elo_change integer,
  result text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_match_state text;
  v_started_at timestamp with time zone;
  v_duration integer;
  v_stale_threshold interval;
  v_stale_count integer;
  v_stale_user_id uuid;
BEGIN
  SELECT state, started_at, COALESCE(duration, 30)
  INTO v_match_state, v_started_at, v_duration
  FROM public.multiplayer_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found: %', p_match_id;
  END IF;

  IF v_match_state = 'completed' THEN
    RETURN QUERY
    SELECT mp.user_id, p.elo_rating, p.elo_rating, 0, mp.result
    FROM public.multiplayer_match_players mp
    JOIN public.profiles p ON p.id = mp.user_id
    WHERE mp.match_id = p_match_id;
    RETURN;
  END IF;

  IF v_match_state IN ('waiting', 'pending', 'countdown') THEN
    v_stale_threshold := make_interval(secs => GREATEST(20, COALESCE(p_stale_seconds, 45)));
    IF EXISTS (
      SELECT 1
      FROM public.multiplayer_match_players
      WHERE match_id = p_match_id
        AND last_seen_at < NOW() - v_stale_threshold
    ) THEN
      UPDATE public.multiplayer_matches
      SET state = 'completed', completed_at = NOW()
      WHERE id = p_match_id;
    END IF;
    RETURN;
  END IF;

  IF v_match_state <> 'in-progress' THEN
    RETURN;
  END IF;

  v_stale_threshold := make_interval(secs => GREATEST(10, COALESCE(p_stale_seconds, 20)));

  SELECT COUNT(*), MIN(user_id::text)::uuid
  INTO v_stale_count, v_stale_user_id
  FROM public.multiplayer_match_players
  WHERE match_id = p_match_id
    AND is_finished = false
    AND last_seen_at < NOW() - v_stale_threshold;

  IF v_stale_count = 1 AND v_stale_user_id IS NOT NULL THEN
    RETURN QUERY
    SELECT * FROM public.forfeit_ranked_match(p_match_id, v_stale_user_id);
    RETURN;
  END IF;

  IF v_stale_count >= 2
     AND v_started_at IS NOT NULL
     AND NOW() >= v_started_at + make_interval(secs => v_duration + 10) THEN
    RETURN QUERY
    SELECT * FROM public.finalize_ranked_match(p_match_id);
    RETURN;
  END IF;

  RETURN;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.sweep_stale_multiplayer_match(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sweep_stale_multiplayer_match(uuid, integer) TO service_role;
