ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS current_streak integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS longest_streak integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_date date NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_streaks_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_streaks_non_negative
      CHECK (current_streak >= 0 AND longest_streak >= 0) NOT VALID;
  END IF;
END $$;

ALTER TABLE public.profiles
  VALIDATE CONSTRAINT profiles_streaks_non_negative;

CREATE TABLE IF NOT EXISTS public.chat_reports (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.chat_messages (id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reported_username text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'other')),
  details text NULL CHECK (details IS NULL OR char_length(details) <= 200),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_reports_pkey PRIMARY KEY (id),
  CONSTRAINT chat_reports_unique_reporter_message UNIQUE (message_id, reporter_user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_reports_status_created
  ON public.chat_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_reports_reporter
  ON public.chat_reports (reporter_user_id, created_at DESC);

ALTER TABLE public.chat_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own chat reports" ON public.chat_reports;
CREATE POLICY "Users can view their own chat reports"
  ON public.chat_reports
  FOR SELECT
  USING (auth.uid() = reporter_user_id);

DROP POLICY IF EXISTS "Admins can view all chat reports" ON public.chat_reports;
CREATE POLICY "Admins can view all chat reports"
  ON public.chat_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.is_admin = true
    )
  );

REVOKE INSERT, UPDATE, DELETE ON TABLE public.chat_reports FROM anon, authenticated;
GRANT SELECT ON TABLE public.chat_reports TO authenticated;
GRANT ALL ON TABLE public.chat_reports TO service_role;
