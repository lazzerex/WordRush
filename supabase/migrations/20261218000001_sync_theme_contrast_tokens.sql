BEGIN;

UPDATE public.themes
SET
  preview_colors = jsonb_set(preview_colors, '{text}', '"#e4e4e7"'::jsonb, true),
  css_variables = jsonb_set(
    jsonb_set(css_variables, '{--color-text-primary}', '"#e4e4e7"'::jsonb, true),
    '{--color-text-tertiary}',
    '"#8b8b96"'::jsonb,
    true
  )
WHERE name = 'default';

UPDATE public.themes
SET css_variables = jsonb_set(css_variables, '{--color-text-tertiary}', '"#8596ae"'::jsonb, true)
WHERE name = 'midnight-blue';

UPDATE public.themes
SET css_variables = jsonb_set(css_variables, '{--color-text-tertiary}', '"#85967a"'::jsonb, true)
WHERE name = 'forest-green';

UPDATE public.themes
SET css_variables = jsonb_set(css_variables, '{--color-text-tertiary}', '"#6b6b74"'::jsonb, true)
WHERE name = 'light-mode';

COMMIT;
