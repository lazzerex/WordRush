BEGIN;

UPDATE public.themes
SET
  preview_colors = jsonb_set(preview_colors, '{accent}', '"#b45309"'::jsonb, true),
  css_variables = jsonb_set(
    jsonb_set(
      jsonb_set(css_variables, '{--color-accent-primary}', '"#b45309"'::jsonb, true),
      '{--color-accent-secondary}',
      '"#92400e"'::jsonb,
      true
    ),
    '{--color-accent-foreground}',
    '"#ffffff"'::jsonb,
    true
  )
WHERE name = 'light-mode';

UPDATE public.themes
SET
  preview_colors = '{"text": "#5ef2a5", "accent": "#f472d0", "background": "#0c0d14"}'::jsonb,
  css_variables = '{"--color-bg-primary": "#0c0d14", "--color-bg-secondary": "#151724", "--color-bg-tertiary": "#22263a", "--color-text-primary": "#5ef2a5", "--color-text-secondary": "#3dd68c", "--color-text-tertiary": "#34a873", "--color-accent-primary": "#f472d0", "--color-accent-secondary": "#d946b8", "--color-accent-foreground": "#0c0d14"}'::jsonb
WHERE name = 'cyberpunk';

COMMIT;
