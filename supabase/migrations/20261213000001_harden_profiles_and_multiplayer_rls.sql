DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  id,
  username,
  elo_rating,
  wins,
  losses,
  draws,
  matches_played
FROM public.profiles;

REVOKE ALL ON public.public_profiles FROM PUBLIC;
GRANT SELECT ON public.public_profiles TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
REVOKE INSERT ON TABLE public.profiles FROM anon, authenticated;

REVOKE UPDATE ON TABLE public.profiles FROM anon, authenticated;
GRANT UPDATE (username, updated_at) ON TABLE public.profiles TO authenticated;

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
    AND elo_rating IS NOT DISTINCT FROM (SELECT p.elo_rating FROM public.profiles p WHERE p.id = auth.uid())
    AND wins IS NOT DISTINCT FROM (SELECT p.wins FROM public.profiles p WHERE p.id = auth.uid())
    AND losses IS NOT DISTINCT FROM (SELECT p.losses FROM public.profiles p WHERE p.id = auth.uid())
    AND draws IS NOT DISTINCT FROM (SELECT p.draws FROM public.profiles p WHERE p.id = auth.uid())
    AND matches_played IS NOT DISTINCT FROM (SELECT p.matches_played FROM public.profiles p WHERE p.id = auth.uid())
    AND last_ranked_at IS NOT DISTINCT FROM (SELECT p.last_ranked_at FROM public.profiles p WHERE p.id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.enqueue_ranked_match(
  p_user_id uuid,
  p_min_elo integer,
  p_max_elo integer
)
RETURNS TABLE (match_id uuid, opponent_id uuid, opponent_elo integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  current_user_elo integer;
  found_opponent_id uuid;
  found_opponent_elo integer;
  new_match_id uuid;
BEGIN
  SELECT COALESCE(elo_rating, 1000) INTO current_user_elo
  FROM public.profiles
  WHERE id = p_user_id;

  IF current_user_elo IS NULL THEN
    current_user_elo := 1000;
  END IF;

  SELECT mq.user_id, mq.elo
  INTO found_opponent_id, found_opponent_elo
  FROM public.multiplayer_queue mq
  WHERE mq.user_id != p_user_id
    AND mq.elo BETWEEN p_min_elo AND p_max_elo
    AND mq.queued_at > NOW() - INTERVAL '5 minutes'
  ORDER BY ABS(mq.elo - current_user_elo) ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF found_opponent_id IS NOT NULL THEN
    INSERT INTO public.multiplayer_matches (duration, state, word_sequence)
    VALUES (30, 'waiting', (
      SELECT ARRAY(
        SELECT word FROM public.word_pool
        WHERE language = 'en'
        ORDER BY random()
        LIMIT 200
      )
    ))
    RETURNING id INTO new_match_id;

    INSERT INTO public.multiplayer_match_players (match_id, user_id, is_host)
    VALUES
      (new_match_id, found_opponent_id, true),
      (new_match_id, p_user_id, false);

    DELETE FROM public.multiplayer_queue
    WHERE user_id IN (found_opponent_id, p_user_id);

    RETURN QUERY
    SELECT new_match_id, found_opponent_id, found_opponent_elo;
  ELSE
    INSERT INTO public.multiplayer_queue (user_id, elo)
    VALUES (p_user_id, current_user_elo)
    ON CONFLICT (user_id) DO UPDATE
    SET elo = current_user_elo, queued_at = NOW();

    RETURN QUERY
    SELECT NULL::uuid, NULL::uuid, NULL::integer;
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.enqueue_ranked_match(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_ranked_match(uuid, integer, integer) TO service_role;

DROP POLICY IF EXISTS "Authenticated users can insert messages" ON public.chat_messages;
DROP POLICY IF EXISTS "Guests can insert messages" ON public.chat_messages;
REVOKE INSERT ON TABLE public.chat_messages FROM anon, authenticated;

DROP POLICY IF EXISTS "Service role can insert chat messages" ON public.chat_messages;
CREATE POLICY "Service role can insert chat messages"
  ON public.chat_messages
  FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can insert their own queue entry" ON public.multiplayer_queue;
DROP POLICY IF EXISTS "Users can update their own queue entry" ON public.multiplayer_queue;
REVOKE INSERT, UPDATE ON TABLE public.multiplayer_queue FROM anon, authenticated;
