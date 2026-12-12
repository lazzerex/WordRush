DROP POLICY IF EXISTS "Players can insert match rows" ON public.multiplayer_match_players;
DROP POLICY IF EXISTS "Players can update their progress" ON public.multiplayer_match_players;
DROP POLICY IF EXISTS "Players can update own matches" ON public.multiplayer_matches;

DROP POLICY IF EXISTS "Service role can manage match players" ON public.multiplayer_match_players;
CREATE POLICY "Service role can manage match players"
  ON public.multiplayer_match_players
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role can manage matches" ON public.multiplayer_matches;
CREATE POLICY "Service role can manage matches"
  ON public.multiplayer_matches
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'multiplayer_match_players_wpm_check'
      AND conrelid = 'public.multiplayer_match_players'::regclass
  ) THEN
    ALTER TABLE public.multiplayer_match_players
      ADD CONSTRAINT multiplayer_match_players_wpm_check
      CHECK (wpm IS NULL OR (wpm >= 0 AND wpm <= 300)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'multiplayer_match_players_accuracy_check'
      AND conrelid = 'public.multiplayer_match_players'::regclass
  ) THEN
    ALTER TABLE public.multiplayer_match_players
      ADD CONSTRAINT multiplayer_match_players_accuracy_check
      CHECK (accuracy IS NULL OR (accuracy >= 0 AND accuracy <= 100)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'multiplayer_match_players_progress_check'
      AND conrelid = 'public.multiplayer_match_players'::regclass
  ) THEN
    ALTER TABLE public.multiplayer_match_players
      ADD CONSTRAINT multiplayer_match_players_progress_check
      CHECK (progress >= 0 AND progress <= 1) NOT VALID;
  END IF;
END $$;

ALTER TABLE public.multiplayer_match_players VALIDATE CONSTRAINT multiplayer_match_players_wpm_check;
ALTER TABLE public.multiplayer_match_players VALIDATE CONSTRAINT multiplayer_match_players_accuracy_check;
ALTER TABLE public.multiplayer_match_players VALIDATE CONSTRAINT multiplayer_match_players_progress_check;

CREATE OR REPLACE FUNCTION public.finalize_ranked_match(p_match_id uuid)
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
  player1_id uuid;
  player2_id uuid;
  player1_wpm numeric;
  player2_wpm numeric;
  player1_current_elo integer;
  player2_current_elo integer;
  player1_games integer;
  player2_games integer;
  player1_new_elo integer;
  player2_new_elo integer;
  player1_score double precision;
  player2_score double precision;
  player1_result text;
  player2_result text;
BEGIN
  SELECT state INTO v_match_state
  FROM public.multiplayer_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found: %', p_match_id;
  END IF;

  IF v_match_state = 'completed' THEN
    RETURN QUERY
    SELECT mp.user_id, p.elo_rating, p.elo_rating, 0, COALESCE(mp.result, 'draw')
    FROM public.multiplayer_match_players mp
    JOIN public.profiles p ON p.id = mp.user_id
    WHERE mp.match_id = p_match_id;
    RETURN;
  END IF;

  IF v_match_state <> 'in-progress' THEN
    RAISE EXCEPTION 'Match % is not in progress (state: %)', p_match_id, v_match_state;
  END IF;

  SELECT
    mp1.user_id, COALESCE(mp1.wpm, 0),
    mp2.user_id, COALESCE(mp2.wpm, 0)
  INTO
    player1_id, player1_wpm,
    player2_id, player2_wpm
  FROM public.multiplayer_match_players mp1
  JOIN public.multiplayer_match_players mp2
    ON mp1.match_id = mp2.match_id
   AND mp1.is_host = true
   AND mp2.is_host = false
  WHERE mp1.match_id = p_match_id;

  IF player1_id IS NULL OR player2_id IS NULL THEN
    RAISE EXCEPTION 'Match % does not have two players', p_match_id;
  END IF;

  SELECT elo_rating, matches_played
  INTO player1_current_elo, player1_games
  FROM public.profiles
  WHERE id = player1_id
  FOR UPDATE;

  SELECT elo_rating, matches_played
  INTO player2_current_elo, player2_games
  FROM public.profiles
  WHERE id = player2_id
  FOR UPDATE;

  IF player1_wpm > player2_wpm THEN
    player1_score := 1.0;
    player2_score := 0.0;
    player1_result := 'win';
    player2_result := 'loss';
  ELSIF player1_wpm < player2_wpm THEN
    player1_score := 0.0;
    player2_score := 1.0;
    player1_result := 'loss';
    player2_result := 'win';
  ELSE
    player1_score := 0.5;
    player2_score := 0.5;
    player1_result := 'draw';
    player2_result := 'draw';
  END IF;

  player1_new_elo := public.calculate_new_elo(
    player1_current_elo,
    player2_current_elo,
    player1_score,
    player1_games
  );

  player2_new_elo := public.calculate_new_elo(
    player2_current_elo,
    player1_current_elo,
    player2_score,
    player2_games
  );

  UPDATE public.profiles
  SET
    elo_rating = player1_new_elo,
    wins = wins + CASE WHEN player1_result = 'win' THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN player1_result = 'loss' THEN 1 ELSE 0 END,
    draws = COALESCE(draws, 0) + CASE WHEN player1_result = 'draw' THEN 1 ELSE 0 END,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = player1_id;

  UPDATE public.profiles
  SET
    elo_rating = player2_new_elo,
    wins = wins + CASE WHEN player2_result = 'win' THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN player2_result = 'loss' THEN 1 ELSE 0 END,
    draws = COALESCE(draws, 0) + CASE WHEN player2_result = 'draw' THEN 1 ELSE 0 END,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = player2_id;

  UPDATE public.multiplayer_match_players
  SET result = player1_result, is_finished = true, is_ready = false
  WHERE match_id = p_match_id AND user_id = player1_id;

  UPDATE public.multiplayer_match_players
  SET result = player2_result, is_finished = true, is_ready = false
  WHERE match_id = p_match_id AND user_id = player2_id;

  UPDATE public.multiplayer_matches
  SET state = 'completed', completed_at = NOW()
  WHERE id = p_match_id;

  RETURN QUERY
  SELECT player1_id, player1_current_elo, player1_new_elo,
         (player1_new_elo - player1_current_elo), player1_result
  UNION ALL
  SELECT player2_id, player2_current_elo, player2_new_elo,
         (player2_new_elo - player2_current_elo), player2_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.forfeit_ranked_match(
  p_match_id uuid,
  p_forfeiting_user_id uuid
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
  v_winner_id uuid;
  v_loser_current_elo integer;
  v_winner_current_elo integer;
  v_loser_games integer;
  v_winner_games integer;
  v_loser_new_elo integer;
  v_winner_new_elo integer;
BEGIN
  SELECT state INTO v_match_state
  FROM public.multiplayer_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found: %', p_match_id;
  END IF;

  IF v_match_state = 'completed' THEN
    RETURN QUERY
    SELECT mp.user_id, p.elo_rating, p.elo_rating, 0, COALESCE(mp.result, 'draw')
    FROM public.multiplayer_match_players mp
    JOIN public.profiles p ON p.id = mp.user_id
    WHERE mp.match_id = p_match_id;
    RETURN;
  END IF;

  IF v_match_state <> 'in-progress' THEN
    RAISE EXCEPTION 'Match % is not in progress (state: %)', p_match_id, v_match_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.multiplayer_match_players
    WHERE match_id = p_match_id AND user_id = p_forfeiting_user_id
  ) THEN
    RAISE EXCEPTION 'User % is not a participant in match %', p_forfeiting_user_id, p_match_id;
  END IF;

  SELECT user_id INTO v_winner_id
  FROM public.multiplayer_match_players
  WHERE match_id = p_match_id AND user_id <> p_forfeiting_user_id
  LIMIT 1;

  IF v_winner_id IS NULL THEN
    RAISE EXCEPTION 'Opponent not found for match %', p_match_id;
  END IF;

  SELECT elo_rating, matches_played
  INTO v_loser_current_elo, v_loser_games
  FROM public.profiles
  WHERE id = p_forfeiting_user_id
  FOR UPDATE;

  SELECT elo_rating, matches_played
  INTO v_winner_current_elo, v_winner_games
  FROM public.profiles
  WHERE id = v_winner_id
  FOR UPDATE;

  v_loser_new_elo := public.calculate_new_elo(
    v_loser_current_elo,
    v_winner_current_elo,
    0.0,
    v_loser_games
  );

  v_winner_new_elo := public.calculate_new_elo(
    v_winner_current_elo,
    v_loser_current_elo,
    1.0,
    v_winner_games
  );

  UPDATE public.profiles
  SET
    elo_rating = v_loser_new_elo,
    losses = losses + 1,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = p_forfeiting_user_id;

  UPDATE public.profiles
  SET
    elo_rating = v_winner_new_elo,
    wins = wins + 1,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = v_winner_id;

  UPDATE public.multiplayer_match_players
  SET result = 'loss', is_finished = true, is_ready = false
  WHERE match_id = p_match_id AND user_id = p_forfeiting_user_id;

  UPDATE public.multiplayer_match_players
  SET result = 'win', is_finished = true, is_ready = false
  WHERE match_id = p_match_id AND user_id = v_winner_id;

  UPDATE public.multiplayer_matches
  SET state = 'completed', completed_at = NOW()
  WHERE id = p_match_id;

  RETURN QUERY
  SELECT p_forfeiting_user_id, v_loser_current_elo, v_loser_new_elo,
         (v_loser_new_elo - v_loser_current_elo), 'loss'::text
  UNION ALL
  SELECT v_winner_id, v_winner_current_elo, v_winner_new_elo,
         (v_winner_new_elo - v_winner_current_elo), 'win'::text;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.finalize_ranked_match(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ranked_match(uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.forfeit_ranked_match(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.forfeit_ranked_match(uuid, uuid) TO service_role;
