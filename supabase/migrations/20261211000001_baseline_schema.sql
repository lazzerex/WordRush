CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  username text NULL,
  email text NULL,
  created_at timestamp with time zone NULL DEFAULT now(),
  updated_at timestamp with time zone NULL DEFAULT now(),
  coins integer NULL DEFAULT 0,
  elo_rating integer NOT NULL DEFAULT 1000,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  matches_played integer NOT NULL DEFAULT 0,
  last_ranked_at timestamp with time zone NULL,
  draws integer NULL DEFAULT 0,
  is_admin boolean NULL DEFAULT false,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE,
  CONSTRAINT profiles_coins_check CHECK (coins >= 0)
);

CREATE INDEX IF NOT EXISTS idx_profiles_elo_rating ON public.profiles USING btree (elo_rating DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_is_admin ON public.profiles USING btree (is_admin) WHERE is_admin = true;

CREATE TABLE IF NOT EXISTS public.themes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name character varying(50) NOT NULL,
  display_name character varying(100) NOT NULL,
  description text NULL,
  price integer NOT NULL DEFAULT 0,
  preview_colors jsonb NOT NULL DEFAULT '{"text": "#d5d5d8", "accent": "#e5a345", "background": "#1a1a1d"}'::jsonb,
  css_variables jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NULL DEFAULT false,
  created_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT themes_pkey PRIMARY KEY (id),
  CONSTRAINT themes_name_key UNIQUE (name),
  CONSTRAINT themes_price_check CHECK (price >= 0)
);

CREATE TABLE IF NOT EXISTS public.typing_results (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  wpm integer NOT NULL,
  accuracy numeric(5, 2) NOT NULL,
  correct_chars integer NOT NULL,
  incorrect_chars integer NOT NULL,
  duration integer NOT NULL,
  theme character varying(50) NULL,
  created_at timestamp with time zone NULL DEFAULT now(),
  language text NULL DEFAULT 'en'::text,
  CONSTRAINT typing_results_pkey PRIMARY KEY (id),
  CONSTRAINT typing_results_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_typing_results_leaderboard ON public.typing_results USING btree (duration, wpm DESC, accuracy DESC, created_at);
CREATE INDEX IF NOT EXISTS idx_typing_results_user ON public.typing_results USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_typing_results_user_id ON public.typing_results USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_typing_results_created_at ON public.typing_results USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_typing_results_duration_wpm ON public.typing_results USING btree (duration, wpm DESC);

CREATE TABLE IF NOT EXISTS public.user_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  active_theme_id uuid NULL,
  created_at timestamp with time zone NULL DEFAULT now(),
  updated_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT user_settings_pkey PRIMARY KEY (id),
  CONSTRAINT user_settings_user_id_key UNIQUE (user_id),
  CONSTRAINT user_settings_active_theme_id_fkey FOREIGN KEY (active_theme_id) REFERENCES public.themes (id) ON DELETE SET NULL,
  CONSTRAINT user_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_settings_user_id ON public.user_settings USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_user_settings_active_theme ON public.user_settings USING btree (active_theme_id);

CREATE TABLE IF NOT EXISTS public.user_themes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  theme_id uuid NOT NULL,
  purchased_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT user_themes_pkey PRIMARY KEY (id),
  CONSTRAINT user_themes_user_id_theme_id_key UNIQUE (user_id, theme_id),
  CONSTRAINT user_themes_theme_id_fkey FOREIGN KEY (theme_id) REFERENCES public.themes (id) ON DELETE CASCADE,
  CONSTRAINT user_themes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_themes_user_id ON public.user_themes USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_user_themes_theme_id ON public.user_themes USING btree (theme_id);

CREATE TABLE IF NOT EXISTS public.word_pool (
  id uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  word text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  language text NULL DEFAULT 'en'::text,
  CONSTRAINT word_pool_pkey PRIMARY KEY (id),
  CONSTRAINT word_pool_word_key UNIQUE (word)
);

CREATE TABLE IF NOT EXISTS public.admin_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  action text NOT NULL,
  target_type text NULL,
  target_id text NULL,
  details jsonb NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT admin_logs_pkey PRIMARY KEY (id),
  CONSTRAINT admin_logs_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_admin_id ON public.admin_logs USING btree (admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_logs_created_at ON public.admin_logs USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_logs_action ON public.admin_logs USING btree (action);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  guest_id text NULL,
  username text NOT NULL,
  message text NOT NULL CHECK (char_length(message) > 0 AND char_length(message) <= 500),
  is_guest boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_pkey PRIMARY KEY (id),
  CONSTRAINT chat_messages_user_or_guest CHECK (
    (user_id IS NOT NULL AND guest_id IS NULL) OR
    (user_id IS NULL AND guest_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON public.chat_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_guest_expiry ON public.chat_messages (created_at) WHERE is_guest = true;
CREATE INDEX IF NOT EXISTS idx_chat_messages_auth_expiry ON public.chat_messages (created_at) WHERE is_guest = false;
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON public.chat_messages (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_messages_guest_id ON public.chat_messages (guest_id) WHERE guest_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.multiplayer_matches (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  duration integer NOT NULL DEFAULT 30,
  state text NOT NULL DEFAULT 'pending'::text,
  word_sequence text[] NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  started_at timestamp with time zone NULL,
  completed_at timestamp with time zone NULL,
  countdown_started_at timestamp with time zone NULL,
  CONSTRAINT multiplayer_matches_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.multiplayer_match_players (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL,
  user_id uuid NOT NULL,
  is_host boolean NOT NULL DEFAULT false,
  wpm numeric NULL,
  accuracy numeric NULL,
  progress numeric NOT NULL DEFAULT 0,
  is_ready boolean NOT NULL DEFAULT false,
  is_finished boolean NOT NULL DEFAULT false,
  result text NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT multiplayer_match_players_pkey PRIMARY KEY (id),
  CONSTRAINT multiplayer_match_players_match_id_user_id_key UNIQUE (match_id, user_id),
  CONSTRAINT multiplayer_match_players_match_id_fkey FOREIGN KEY (match_id) REFERENCES public.multiplayer_matches (id) ON DELETE CASCADE,
  CONSTRAINT multiplayer_match_players_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_multiplayer_match_players_match_id ON public.multiplayer_match_players USING btree (match_id);
CREATE INDEX IF NOT EXISTS idx_multiplayer_match_players_user_id ON public.multiplayer_match_players USING btree (user_id);

CREATE TABLE IF NOT EXISTS public.multiplayer_queue (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  elo integer NOT NULL,
  queued_at timestamp with time zone NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'waiting'::text,
  CONSTRAINT multiplayer_queue_pkey PRIMARY KEY (id),
  CONSTRAINT multiplayer_queue_user_id_key UNIQUE (user_id),
  CONSTRAINT multiplayer_queue_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_multiplayer_queue_queued_at ON public.multiplayer_queue USING btree (queued_at);

CREATE OR REPLACE FUNCTION public.touch_multiplayer_match_players()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.profiles (id, username, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    NEW.email
  );
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.initialize_user_gamification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  default_theme_id uuid;
BEGIN
  SELECT id INTO default_theme_id
  FROM public.themes
  WHERE is_default = true
  LIMIT 1;

  IF default_theme_id IS NOT NULL THEN
    INSERT INTO public.user_themes (user_id, theme_id)
    VALUES (NEW.id, default_theme_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.user_settings (user_id, active_theme_id, updated_at)
    VALUES (NEW.id, default_theme_id, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET active_theme_id = EXCLUDED.active_theme_id,
          updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.add_coins(user_uuid uuid, amount integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  UPDATE public.profiles
  SET coins = COALESCE(coins, 0) + amount
  WHERE id = user_uuid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_user_coins(p_user_id uuid, p_amount integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_new_balance integer;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'p_amount must be positive, got %', p_amount;
  END IF;

  UPDATE public.profiles
  SET coins = COALESCE(coins, 0) + p_amount
  WHERE id = p_user_id
  RETURNING coins INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No profile found for user %', p_user_id;
  END IF;

  RETURN v_new_balance;
END;
$function$;

CREATE OR REPLACE FUNCTION public.insert_validated_typing_result(
  p_user_id uuid,
  p_wpm integer,
  p_accuracy numeric,
  p_correct_chars integer,
  p_incorrect_chars integer,
  p_duration integer,
  p_theme text,
  p_language text
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  wpm integer,
  accuracy numeric,
  correct_chars integer,
  incorrect_chars integer,
  duration integer,
  theme character varying,
  created_at timestamp with time zone,
  language text
)
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  RETURN QUERY
  INSERT INTO public.typing_results (
    user_id, wpm, accuracy, correct_chars, incorrect_chars, duration, theme, language, created_at
  ) VALUES (
    p_user_id, p_wpm, p_accuracy, p_correct_chars, p_incorrect_chars, p_duration, p_theme, p_language, NOW()
  )
  RETURNING *;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_admin_id uuid,
  p_action text,
  p_target_type text DEFAULT NULL::text,
  p_target_id uuid DEFAULT NULL::uuid,
  p_details jsonb DEFAULT NULL::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_log_id uuid;
BEGIN
  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (p_admin_id, p_action, p_target_type, p_target_id::text, p_details)
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_chat_messages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  deleted_count integer;
BEGIN
  WITH deleted_guests AS (
    DELETE FROM public.chat_messages
    WHERE is_guest = true
      AND created_at < NOW() - INTERVAL '1 hour'
    RETURNING *
  ),
  deleted_auth AS (
    DELETE FROM public.chat_messages
    WHERE is_guest = false
      AND created_at < NOW() - INTERVAL '24 hours'
    RETURNING *
  )
  SELECT COUNT(*) INTO deleted_count
  FROM (
    SELECT * FROM deleted_guests
    UNION ALL
    SELECT * FROM deleted_auth
  ) AS combined;

  RETURN deleted_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.calculate_elo_expected(rating_a integer, rating_b integer)
RETURNS double precision
LANGUAGE plpgsql
IMMUTABLE
AS $function$
BEGIN
  RETURN 1.0 / (1.0 + POWER(10.0, (rating_b - rating_a) / 400.0));
END;
$function$;

CREATE OR REPLACE FUNCTION public.calculate_new_elo(
  current_elo integer,
  opponent_elo integer,
  actual_score double precision,
  games_played integer
)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $function$
DECLARE
  k_factor integer;
  expected_score double precision;
  elo_change integer;
BEGIN
  IF games_played < 30 THEN
    k_factor := 32;
  ELSIF games_played < 100 THEN
    k_factor := 24;
  ELSE
    k_factor := 16;
  END IF;

  expected_score := public.calculate_elo_expected(current_elo, opponent_elo);
  elo_change := ROUND(k_factor * (actual_score - expected_score));

  RETURN GREATEST(100, current_elo + elo_change);
END;
$function$;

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
  SELECT elo_rating INTO current_user_elo
  FROM public.profiles
  WHERE id = p_user_id;

  SELECT mq.user_id, mq.elo
  INTO found_opponent_id, found_opponent_elo
  FROM public.multiplayer_queue mq
  WHERE mq.user_id != p_user_id
    AND mq.elo BETWEEN p_min_elo AND p_max_elo
    AND mq.queued_at > NOW() - INTERVAL '5 minutes'
  ORDER BY ABS(mq.elo - current_user_elo) ASC
  LIMIT 1;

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

CREATE OR REPLACE FUNCTION public.finalize_ranked_match(p_match_id uuid)
RETURNS TABLE (
  player_id uuid,
  old_elo integer,
  new_elo integer,
  elo_change integer,
  result text
)
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  player1_id uuid;
  player2_id uuid;
  player1_wpm integer;
  player2_wpm integer;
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
  SELECT
    mp1.user_id, mp1.wpm,
    mp2.user_id, mp2.wpm
  INTO
    player1_id, player1_wpm,
    player2_id, player2_wpm
  FROM public.multiplayer_match_players mp1
  CROSS JOIN public.multiplayer_match_players mp2
  WHERE mp1.match_id = p_match_id
    AND mp2.match_id = p_match_id
    AND mp1.is_host = true
    AND mp2.is_host = false;

  SELECT elo_rating, matches_played
  INTO player1_current_elo, player1_games
  FROM public.profiles
  WHERE id = player1_id;

  SELECT elo_rating, matches_played
  INTO player2_current_elo, player2_games
  FROM public.profiles
  WHERE id = player2_id;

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
    draws = draws + CASE WHEN player1_result = 'draw' THEN 1 ELSE 0 END,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = player1_id;

  UPDATE public.profiles
  SET
    elo_rating = player2_new_elo,
    wins = wins + CASE WHEN player2_result = 'win' THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN player2_result = 'loss' THEN 1 ELSE 0 END,
    draws = draws + CASE WHEN player2_result = 'draw' THEN 1 ELSE 0 END,
    matches_played = matches_played + 1,
    last_ranked_at = NOW()
  WHERE id = player2_id;

  UPDATE public.multiplayer_match_players
  SET result = player1_result
  WHERE match_id = p_match_id AND user_id = player1_id;

  UPDATE public.multiplayer_match_players
  SET result = player2_result
  WHERE match_id = p_match_id AND user_id = player2_id;

  RETURN QUERY
  SELECT player1_id, player1_current_elo, player1_new_elo,
         (player1_new_elo - player1_current_elo), player1_result
  UNION ALL
  SELECT player2_id, player2_current_elo, player2_new_elo,
         (player2_new_elo - player2_current_elo), player2_result;
END;
$function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_user_created_gamification'
      AND tgrelid = 'public.profiles'::regclass
  ) THEN
    CREATE TRIGGER on_user_created_gamification
      AFTER INSERT ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.initialize_user_gamification();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_touch_multiplayer_match_players'
      AND tgrelid = 'public.multiplayer_match_players'::regclass
  ) THEN
    CREATE TRIGGER trg_touch_multiplayer_match_players
      BEFORE UPDATE ON public.multiplayer_match_players
      FOR EACH ROW
      EXECUTE FUNCTION public.touch_multiplayer_match_players();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_auth_user_created'
      AND tgrelid = 'auth.users'::regclass
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.multiplayer_match_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.multiplayer_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.multiplayer_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.typing_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.word_pool ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view all admin logs" ON public.admin_logs;
CREATE POLICY "Admins can view all admin logs"
  ON public.admin_logs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.is_admin = true
    )
  );

DROP POLICY IF EXISTS "System can insert admin logs" ON public.admin_logs;
CREATE POLICY "System can insert admin logs"
  ON public.admin_logs
  FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can read chat messages" ON public.chat_messages;
CREATE POLICY "Anyone can read chat messages"
  ON public.chat_messages
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert messages" ON public.chat_messages;
CREATE POLICY "Authenticated users can insert messages"
  ON public.chat_messages
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND is_guest = false
    AND guest_id IS NULL
  );

DROP POLICY IF EXISTS "Guests can insert messages" ON public.chat_messages;
CREATE POLICY "Guests can insert messages"
  ON public.chat_messages
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NULL
    AND is_guest = true
    AND user_id IS NULL
    AND guest_id IS NOT NULL
  );

DROP POLICY IF EXISTS "Users can delete own messages" ON public.chat_messages;
CREATE POLICY "Users can delete own messages"
  ON public.chat_messages
  FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can delete any message" ON public.chat_messages;
CREATE POLICY "Service role can delete any message"
  ON public.chat_messages
  FOR DELETE
  USING ((auth.jwt() ->> 'role'::text) = 'service_role'::text);

DROP POLICY IF EXISTS "Players can insert match rows" ON public.multiplayer_match_players;
CREATE POLICY "Players can insert match rows"
  ON public.multiplayer_match_players
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can update their progress" ON public.multiplayer_match_players;
CREATE POLICY "Players can update their progress"
  ON public.multiplayer_match_players
  FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can view match roster" ON public.multiplayer_match_players;
CREATE POLICY "Players can view match roster"
  ON public.multiplayer_match_players
  FOR SELECT
  USING (
    match_id IN (
      SELECT m.match_id
      FROM public.multiplayer_match_players m
      WHERE m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Players can view own matches" ON public.multiplayer_matches;
CREATE POLICY "Players can view own matches"
  ON public.multiplayer_matches
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.multiplayer_match_players m
      WHERE m.match_id = multiplayer_matches.id
        AND m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Players can update own matches" ON public.multiplayer_matches;
CREATE POLICY "Players can update own matches"
  ON public.multiplayer_matches
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.multiplayer_match_players m
      WHERE m.match_id = multiplayer_matches.id
        AND m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Service role can manage all queue entries" ON public.multiplayer_queue;
CREATE POLICY "Service role can manage all queue entries"
  ON public.multiplayer_queue
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can view all queue entries" ON public.multiplayer_queue;
CREATE POLICY "Users can view all queue entries"
  ON public.multiplayer_queue
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own queue entry" ON public.multiplayer_queue;
CREATE POLICY "Users can insert their own queue entry"
  ON public.multiplayer_queue
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own queue entry" ON public.multiplayer_queue;
CREATE POLICY "Users can update their own queue entry"
  ON public.multiplayer_queue
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own queue entry" ON public.multiplayer_queue;
CREATE POLICY "Users can delete their own queue entry"
  ON public.multiplayer_queue
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Public profiles are viewable by everyone"
  ON public.profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Service role updates profiles" ON public.profiles;
CREATE POLICY "Service role updates profiles"
  ON public.profiles
  FOR UPDATE
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Anyone can view themes" ON public.themes;
CREATE POLICY "Anyone can view themes"
  ON public.themes
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Public can view all typing results" ON public.typing_results;
CREATE POLICY "Public can view all typing results"
  ON public.typing_results
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Results are immutable" ON public.typing_results;
CREATE POLICY "Results are immutable"
  ON public.typing_results
  FOR UPDATE
  USING (false);

DROP POLICY IF EXISTS "Service role inserts typing results" ON public.typing_results;
CREATE POLICY "Service role inserts typing results"
  ON public.typing_results
  FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can insert own results" ON public.typing_results;
CREATE POLICY "Users can insert own results"
  ON public.typing_results
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own results" ON public.typing_results;
CREATE POLICY "Users can delete own results"
  ON public.typing_results
  FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view their own settings" ON public.user_settings;
CREATE POLICY "Users can view their own settings"
  ON public.user_settings
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own settings" ON public.user_settings;
CREATE POLICY "Users can insert their own settings"
  ON public.user_settings
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own settings" ON public.user_settings;
CREATE POLICY "Users can update their own settings"
  ON public.user_settings
  FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view their own themes" ON public.user_themes;
CREATE POLICY "Users can view their own themes"
  ON public.user_themes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own themes" ON public.user_themes;
CREATE POLICY "Users can insert their own themes"
  ON public.user_themes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own themes" ON public.user_themes;
CREATE POLICY "Users can delete their own themes"
  ON public.user_themes
  FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can view word pool" ON public.word_pool;
CREATE POLICY "Anyone can view word pool"
  ON public.word_pool
  FOR SELECT
  TO anon, authenticated
  USING (true);

DO $$
DECLARE
  v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY[
      'chat_messages',
      'typing_results',
      'profiles',
      'multiplayer_matches',
      'multiplayer_match_players'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END $$;
