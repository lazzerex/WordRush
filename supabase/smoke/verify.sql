DO $$
DECLARE
  v_theme_count integer;
  v_word_count integer;
  v_default_tertiary text;
  v_user1 uuid := '11111111-1111-4111-8111-111111111111';
  v_user2 uuid := '22222222-2222-4222-8222-222222222222';
  v_paid_theme_id uuid;
  v_purchase jsonb;
  v_new_balance integer;
  v_match_id uuid;
  v_forfeit_match_id uuid;
  v_sweep_match_id uuid;
  v_abort_match_id uuid;
  v_chat_msg_id uuid;
  v_finalize_rows integer;
  v_forfeit_rows integer;
  v_sweep_rows integer;
  v_stats jsonb;
  v_anon_profiles integer;
  v_anon_public_profiles integer;
  v_auth_visible_profiles integer;
  v_denied boolean;
BEGIN
  SELECT COUNT(*) INTO v_theme_count FROM public.themes;
  IF v_theme_count < 7 THEN
    RAISE EXCEPTION 'Expected at least 7 seeded themes, got %', v_theme_count;
  END IF;

  SELECT COUNT(*) INTO v_word_count FROM public.word_pool;
  IF v_word_count < 100 THEN
    RAISE EXCEPTION 'Expected seeded word_pool rows, got %', v_word_count;
  END IF;

  SELECT css_variables->>'--color-text-tertiary'
  INTO v_default_tertiary
  FROM public.themes
  WHERE name = 'default';
  IF v_default_tertiary <> '#8b8b96' THEN
    RAISE EXCEPTION 'Expected synced default tertiary token #8b8b96, got %', v_default_tertiary;
  END IF;

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_user1, 'alice@example.test', '{"username":"alice"}'::jsonb),
    (v_user2, 'bob@example.test', '{"username":"bob"}'::jsonb);

  IF (SELECT COUNT(*) FROM public.profiles WHERE id IN (v_user1, v_user2)) <> 2 THEN
    RAISE EXCEPTION 'Expected signup trigger to create 2 profiles';
  END IF;

  IF (SELECT COUNT(*) FROM public.user_themes WHERE user_id IN (v_user1, v_user2)) < 2 THEN
    RAISE EXCEPTION 'Expected gamification trigger to assign default theme';
  END IF;

  SET LOCAL ROLE anon;
  SELECT COUNT(*) INTO v_anon_profiles FROM public.profiles;
  IF v_anon_profiles <> 0 THEN
    RAISE EXCEPTION 'Expected anon to see 0 profiles rows under RLS, got %', v_anon_profiles;
  END IF;

  SELECT COUNT(*) INTO v_anon_public_profiles FROM public.public_profiles;
  IF v_anon_public_profiles <> 2 THEN
    RAISE EXCEPTION 'Expected anon to read 2 public_profiles rows, got %', v_anon_public_profiles;
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.chat_messages (guest_id, username, message, is_guest)
    VALUES ('guest-1', 'guest_test', 'hi', true);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected direct anon chat_messages INSERT to be revoked';
  END IF;
  RESET ROLE;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user1::text, true);
  SELECT COUNT(*) INTO v_auth_visible_profiles FROM public.profiles;
  IF v_auth_visible_profiles <> 1 THEN
    RAISE EXCEPTION 'Expected authenticated user to see only own profile, got %', v_auth_visible_profiles;
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.enqueue_ranked_match(v_user1, 800, 1200);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected authenticated EXECUTE on enqueue_ranked_match to be revoked';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.sweep_stale_multiplayer_match(v_user1, 20);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected authenticated EXECUTE on sweep_stale_multiplayer_match to be revoked';
  END IF;
  RESET ROLE;

  SELECT id INTO v_paid_theme_id FROM public.themes WHERE name = 'midnight-blue';
  IF v_paid_theme_id IS NULL THEN
    RAISE EXCEPTION 'Missing midnight-blue theme';
  END IF;

  SET LOCAL ROLE service_role;
  v_denied := false;
  BEGIN
    PERFORM public.purchase_theme(v_user1, v_paid_theme_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INSUFFICIENT_COINS%' THEN
      v_denied := true;
    END IF;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected purchase_theme to fail with INSUFFICIENT_COINS';
  END IF;

  SELECT public.increment_user_coins(v_user1, 1000) INTO v_new_balance;
  IF v_new_balance <> 1000 THEN
    RAISE EXCEPTION 'Expected coin balance 1000, got %', v_new_balance;
  END IF;

  SELECT public.purchase_theme(v_user1, v_paid_theme_id) INTO v_purchase;
  IF (v_purchase->>'remainingCoins')::integer <> 500 THEN
    RAISE EXCEPTION 'Expected remainingCoins 500, got %', v_purchase;
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.purchase_theme(v_user1, v_paid_theme_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%ALREADY_OWNED%' THEN
      v_denied := true;
    END IF;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected duplicate purchase_theme to fail with ALREADY_OWNED';
  END IF;

  PERFORM public.enqueue_ranked_match(v_user1, 800, 1200);
  SELECT match_id INTO v_match_id FROM public.enqueue_ranked_match(v_user2, 800, 1200);
  IF v_match_id IS NULL THEN
    RAISE EXCEPTION 'Expected enqueue_ranked_match to match two queued players';
  END IF;

  UPDATE public.multiplayer_matches
  SET state = 'in-progress', started_at = NOW() - INTERVAL '30 seconds'
  WHERE id = v_match_id;

  UPDATE public.multiplayer_match_players
  SET wpm = 95, accuracy = 98, progress = 0.45, is_finished = true
  WHERE match_id = v_match_id AND user_id = v_user1;

  UPDATE public.multiplayer_match_players
  SET wpm = 80, accuracy = 96, progress = 0.38, is_finished = true
  WHERE match_id = v_match_id AND user_id = v_user2;

  SELECT COUNT(*) INTO v_finalize_rows FROM public.finalize_ranked_match(v_match_id);
  IF v_finalize_rows <> 2 THEN
    RAISE EXCEPTION 'Expected finalize_ranked_match to return 2 rows, got %', v_finalize_rows;
  END IF;

  IF (SELECT state FROM public.multiplayer_matches WHERE id = v_match_id) <> 'completed' THEN
    RAISE EXCEPTION 'Expected finalized match to be completed';
  END IF;

  PERFORM public.enqueue_ranked_match(v_user1, 800, 1400);
  SELECT match_id INTO v_forfeit_match_id FROM public.enqueue_ranked_match(v_user2, 800, 1400);
  IF v_forfeit_match_id IS NULL THEN
    RAISE EXCEPTION 'Expected second match for forfeit smoke test';
  END IF;

  UPDATE public.multiplayer_matches
  SET state = 'in-progress', started_at = NOW() - INTERVAL '10 seconds'
  WHERE id = v_forfeit_match_id;

  SELECT COUNT(*) INTO v_forfeit_rows
  FROM public.forfeit_ranked_match(v_forfeit_match_id, v_user2);
  IF v_forfeit_rows <> 2 THEN
    RAISE EXCEPTION 'Expected forfeit_ranked_match to return 2 rows, got %', v_forfeit_rows;
  END IF;

  IF (SELECT result FROM public.multiplayer_match_players WHERE match_id = v_forfeit_match_id AND user_id = v_user1) <> 'win' THEN
    RAISE EXCEPTION 'Expected non-forfeiting player to win on forfeit';
  END IF;

  PERFORM public.enqueue_ranked_match(v_user1, 800, 1500);
  SELECT match_id INTO v_sweep_match_id FROM public.enqueue_ranked_match(v_user2, 800, 1500);
  IF v_sweep_match_id IS NULL THEN
    RAISE EXCEPTION 'Expected third match for stale sweeper smoke test';
  END IF;

  UPDATE public.multiplayer_matches
  SET state = 'in-progress', started_at = NOW() - INTERVAL '10 seconds'
  WHERE id = v_sweep_match_id;

  SELECT COUNT(*) INTO v_sweep_rows
  FROM public.sweep_stale_multiplayer_match(v_sweep_match_id, 20);
  IF v_sweep_rows <> 0 THEN
    RAISE EXCEPTION 'Expected fresh match sweep to be a no-op, got % rows', v_sweep_rows;
  END IF;

  IF (SELECT state FROM public.multiplayer_matches WHERE id = v_sweep_match_id) <> 'in-progress' THEN
    RAISE EXCEPTION 'Expected fresh match to remain in-progress after sweep';
  END IF;

  UPDATE public.multiplayer_match_players
  SET last_seen_at = NOW() - INTERVAL '30 seconds'
  WHERE match_id = v_sweep_match_id AND user_id = v_user2;

  SELECT COUNT(*) INTO v_sweep_rows
  FROM public.sweep_stale_multiplayer_match(v_sweep_match_id, 20);
  IF v_sweep_rows <> 2 THEN
    RAISE EXCEPTION 'Expected stale in-progress sweep to settle 2 rows, got %', v_sweep_rows;
  END IF;

  IF (SELECT state FROM public.multiplayer_matches WHERE id = v_sweep_match_id) <> 'completed' THEN
    RAISE EXCEPTION 'Expected swept stale match to be completed';
  END IF;

  IF (SELECT result FROM public.multiplayer_match_players WHERE match_id = v_sweep_match_id AND user_id = v_user1) <> 'win' THEN
    RAISE EXCEPTION 'Expected active player to win when opponent goes stale';
  END IF;

  PERFORM public.enqueue_ranked_match(v_user1, 800, 1500);
  SELECT match_id INTO v_abort_match_id FROM public.enqueue_ranked_match(v_user2, 800, 1500);
  IF v_abort_match_id IS NULL THEN
    RAISE EXCEPTION 'Expected fourth match for pregame stale abort smoke test';
  END IF;

  UPDATE public.multiplayer_match_players
  SET last_seen_at = NOW() - INTERVAL '60 seconds'
  WHERE match_id = v_abort_match_id AND user_id = v_user2;

  SELECT COUNT(*) INTO v_sweep_rows
  FROM public.sweep_stale_multiplayer_match(v_abort_match_id, 45);
  IF v_sweep_rows <> 0 THEN
    RAISE EXCEPTION 'Expected pregame stale abort to return 0 ELO rows, got %', v_sweep_rows;
  END IF;

  IF (SELECT state FROM public.multiplayer_matches WHERE id = v_abort_match_id) <> 'completed' THEN
    RAISE EXCEPTION 'Expected stale waiting match to be aborted to completed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.multiplayer_match_players
    WHERE match_id = v_abort_match_id AND result IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Expected aborted waiting match to leave player results null';
  END IF;

  SELECT public.get_admin_dashboard_stats() INTO v_stats;
  IF (v_stats->>'totalUsers')::integer <> 2 THEN
    RAISE EXCEPTION 'Expected get_admin_dashboard_stats totalUsers=2, got %', v_stats;
  END IF;

  IF (SELECT preferences FROM public.user_settings WHERE user_id = v_user1) <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Expected user_settings.preferences default to be empty json object';
  END IF;

  UPDATE public.user_settings
  SET preferences = '{"test":{"mode":"words","wordCount":25}}'::jsonb
  WHERE user_id = v_user1;

  IF (SELECT preferences->'test'->>'mode' FROM public.user_settings WHERE user_id = v_user1) <> 'words' THEN
    RAISE EXCEPTION 'Expected updated user_settings.preferences to persist test.mode';
  END IF;

  v_denied := false;
  BEGIN
    UPDATE public.user_settings
    SET preferences = '[1,2]'::jsonb
    WHERE user_id = v_user1;
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected non-object user_settings.preferences to fail check constraint';
  END IF;

  IF (SELECT longest_streak FROM public.profiles WHERE id = v_user1) <> 0 THEN
    RAISE EXCEPTION 'Expected profiles.longest_streak default 0';
  END IF;

  UPDATE public.profiles
  SET current_streak = 3, longest_streak = 7, last_activity_date = CURRENT_DATE
  WHERE id = v_user1;

  v_denied := false;
  BEGIN
    UPDATE public.profiles
    SET longest_streak = -1
    WHERE id = v_user1;
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected negative longest_streak to fail check constraint';
  END IF;

  INSERT INTO public.chat_messages (user_id, username, message, is_guest)
  VALUES (v_user2, 'bob', 'sample message', false)
  RETURNING id INTO v_chat_msg_id;

  INSERT INTO public.chat_reports (message_id, reporter_user_id, reported_username, reason)
  VALUES (v_chat_msg_id, v_user1, 'bob', 'spam');

  v_denied := false;
  BEGIN
    INSERT INTO public.chat_reports (message_id, reporter_user_id, reported_username, reason)
    VALUES (v_chat_msg_id, v_user1, 'bob', 'spam');
  EXCEPTION WHEN unique_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected duplicate chat_reports row to fail unique constraint';
  END IF;
  RESET ROLE;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user1::text, true);
  v_denied := false;
  BEGIN
    INSERT INTO public.chat_reports (message_id, reporter_user_id, reported_username, reason)
    VALUES (v_chat_msg_id, v_user1, 'bob', 'other');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Expected direct authenticated chat_reports INSERT to be revoked';
  END IF;
  RESET ROLE;
END $$;
