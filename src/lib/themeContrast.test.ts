import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDefaultThemeVariables } from './theme';

const GLOBALS_CSS_PATH = path.resolve(process.cwd(), 'src/app/globals.css');
const DOCK_CSS_PATH = path.resolve(process.cwd(), 'src/components/Dock.css');
const SEED_SQL_PATH = path.resolve(process.cwd(), 'supabase/seed.sql');

function parseSeededThemes(sql: string): Array<{ name: string; vars: Record<string, string> }> {
  const firstLine = sql.split(/\r?\n/)[0] ?? '';
  const regex = /'([a-z-]+)',\s*'[^']+',\s*'[^']*',\s*\d+,\s*'\{[^}]+\}',\s*'(\{[^}]+\})'/g;
  const themes: Array<{ name: string; vars: Record<string, string> }> = [];
  let match = regex.exec(firstLine);
  while (match !== null) {
    const name = match[1];
    const varsJson = match[2];
    if (name && varsJson) {
      themes.push({ name, vars: JSON.parse(varsJson) as Record<string, string> });
    }
    match = regex.exec(firstLine);
  }
  return themes;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got ${hex}`);
  }
  const value = Number.parseInt(clean, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseThemeTokens(css: string): Record<string, string> {
  const themeMatch = css.match(/@theme\s*\{([\s\S]*?)\}/);
  if (!themeMatch) {
    throw new Error('Missing @theme block in globals.css');
  }
  const tokens: Record<string, string> = {};
  const tokenRegex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  const block = themeMatch[1] ?? '';
  let match = tokenRegex.exec(block);
  while (match !== null) {
    const key = match[1];
    const value = match[2];
    if (key && value) {
      tokens[key] = value.trim();
    }
    match = tokenRegex.exec(block);
  }
  return tokens;
}

describe('theme tokens and CSS accessibility contract', () => {
  const globalsCss = readFileSync(GLOBALS_CSS_PATH, 'utf8');
  const dockCss = readFileSync(DOCK_CSS_PATH, 'utf8');
  const themeTokens = parseThemeTokens(globalsCss);
  const defaultThemeVars = getDefaultThemeVariables();

  it('places all @import statements before any CSS rules', () => {
    const stripped = globalsCss.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const firstNonImportLine = stripped
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .findIndex((line) => !line.startsWith('@import '));
    const lines = stripped
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const laterImports = lines
      .slice(firstNonImportLine)
      .filter((line) => line.startsWith('@import '));
    expect(laterImports).toEqual([]);
  });

  it('keeps default theme tokens synchronized between globals.css and theme.ts', () => {
    for (const [token, expectedValue] of Object.entries(defaultThemeVars)) {
      expect(themeTokens[token]).toBe(expectedValue);
    }
  });

  it('meets WCAG AA (>= 4.5:1) contrast for default text and accent pairs', () => {
    const bgPrimary = themeTokens['--color-bg-primary'] ?? '';
    const bgSecondary = themeTokens['--color-bg-secondary'] ?? '';
    const textPrimary = themeTokens['--color-text-primary'] ?? '';
    const textSecondary = themeTokens['--color-text-secondary'] ?? '';
    const textTertiary = themeTokens['--color-text-tertiary'] ?? '';
    const accentPrimary = themeTokens['--color-accent-primary'] ?? '';
    const accentForeground = themeTokens['--color-accent-foreground'] ?? '';
    const errorColor = themeTokens['--color-error'] ?? '';

    expect(contrastRatio(textPrimary, bgPrimary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textPrimary, bgSecondary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textSecondary, bgPrimary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textSecondary, bgSecondary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textTertiary, bgPrimary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textTertiary, bgSecondary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(accentForeground, accentPrimary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(errorColor, bgPrimary)).toBeGreaterThanOrEqual(4.5);
  });

  it('has zero unresolved var(--color-*) references in globals.css and Dock.css', () => {
    const combinedCss = `${globalsCss}\n${dockCss}`;
    const referenced = new Set<string>();
    const varRegex = /var\((--color-[a-z0-9-]+)\)/gi;
    let match = varRegex.exec(combinedCss);
    while (match !== null) {
      if (match[1]) {
        referenced.add(match[1]);
      }
      match = varRegex.exec(combinedCss);
    }
    const unresolved = Array.from(referenced).filter((token) => !(token in themeTokens));
    expect(unresolved).toEqual([]);
  });

  it('preserves visible :focus-visible outlines in globals.css and Dock.css', () => {
    const focusBlock = globalsCss.match(/:focus-visible\s*\{([\s\S]*?)\}/);
    expect(focusBlock).not.toBeNull();
    expect(focusBlock?.[1]).toMatch(/outline\s*:\s*2px\s+solid/);
    expect(focusBlock?.[1]).not.toMatch(/outline\s*:\s*none/);

    const dockItemBlock = dockCss.match(/\.dock-item\s*\{([\s\S]*?)\}/);
    expect(dockItemBlock).not.toBeNull();
    expect(dockItemBlock?.[1]).not.toMatch(/outline\s*:\s*none/);

    const dockFocusBlock = dockCss.match(/\.dock-item:focus-visible\s*\{([\s\S]*?)\}/);
    expect(dockFocusBlock).not.toBeNull();
    expect(dockFocusBlock?.[1]).toMatch(/outline\s*:\s*2px\s+solid/);

    expect(dockCss).not.toContain('#060010');
    expect(dockCss).not.toContain('#222');
  });

  it('disables motion cleanly under prefers-reduced-motion without re-enabling animations', () => {
    const reducedMotionMatch = globalsCss.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/
    );
    expect(reducedMotionMatch).not.toBeNull();
    expect(reducedMotionMatch?.[1]).toContain('animation: none !important');
    expect(reducedMotionMatch?.[1]).not.toContain('wrFadeMinimal');
  });

  it('meets WCAG AA (>= 4.5:1) contrast across all seeded themes and syncs default theme', () => {
    const seedSql = readFileSync(SEED_SQL_PATH, 'utf8');
    const seededThemes = parseSeededThemes(seedSql);
    expect(seededThemes.length).toBeGreaterThanOrEqual(7);

    const defaultSeed = seededThemes.find((theme) => theme.name === 'default');
    expect(defaultSeed).toBeDefined();
    expect(defaultSeed?.vars['--color-text-tertiary']).toBe(
      defaultThemeVars['--color-text-tertiary']
    );
    expect(defaultSeed?.vars['--color-text-primary']).toBe(
      defaultThemeVars['--color-text-primary']
    );

    for (const theme of seededThemes) {
      const bgPrimary = theme.vars['--color-bg-primary'] ?? '';
      const bgSecondary = theme.vars['--color-bg-secondary'] ?? '';
      const textPrimary = theme.vars['--color-text-primary'] ?? '';
      const textSecondary = theme.vars['--color-text-secondary'] ?? '';
      const textTertiary = theme.vars['--color-text-tertiary'] ?? '';
      const accentPrimary = theme.vars['--color-accent-primary'] ?? '';
      const accentForeground =
        theme.vars['--color-accent-foreground'] ??
        defaultThemeVars['--color-accent-foreground'] ??
        '#18181b';

      expect(
        contrastRatio(textPrimary, bgPrimary),
        `${theme.name} primary/bg1`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textPrimary, bgSecondary),
        `${theme.name} primary/bg2`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textSecondary, bgPrimary),
        `${theme.name} secondary/bg1`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textSecondary, bgSecondary),
        `${theme.name} secondary/bg2`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textTertiary, bgPrimary),
        `${theme.name} tertiary/bg1`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textTertiary, bgSecondary),
        `${theme.name} tertiary/bg2`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(accentPrimary, bgPrimary),
        `${theme.name} accent/bg1`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(accentPrimary, bgSecondary),
        `${theme.name} accent/bg2`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(accentForeground, accentPrimary),
        `${theme.name} accentFg/accent`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('maps unthemed dark zinc utility classes to theme tokens for Light Mode', () => {
    expect(globalsCss).toContain('.bg-zinc-950');
    expect(globalsCss).toContain('.bg-zinc-900\\/50');
    expect(globalsCss).toContain('.bg-zinc-800\\/40');
    expect(globalsCss).toContain('.bg-zinc-700');
    expect(globalsCss).toContain('.text-zinc-300');
    expect(globalsCss).toContain('.text-yellow-500');
    expect(globalsCss).toContain('.bg-yellow-500');
    expect(globalsCss).toContain('color: var(--color-accent-foreground) !important');
    expect(globalsCss).toContain('cursor: pointer');
    expect(globalsCss).toContain('var(--font-inter-vi), var(--font-inter)');
    expect(globalsCss).toContain('var(--font-roboto-mono-vi), var(--font-roboto-mono)');
  });
});
