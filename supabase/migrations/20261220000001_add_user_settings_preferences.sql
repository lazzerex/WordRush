ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_settings_preferences_is_object'
      AND conrelid = 'public.user_settings'::regclass
  ) THEN
    ALTER TABLE public.user_settings
      ADD CONSTRAINT user_settings_preferences_is_object
      CHECK (jsonb_typeof(preferences) = 'object') NOT VALID;
  END IF;
END $$;

ALTER TABLE public.user_settings
  VALIDATE CONSTRAINT user_settings_preferences_is_object;
