import { describe, expect, it } from 'vitest';
import { canActivateTheme, mapPurchaseThemeError, parseThemeIdPayload } from './shopValidation';

describe('parseThemeIdPayload', () => {
  it('accepts valid UUID themeId payloads', () => {
    expect(parseThemeIdPayload({ themeId: '550e8400-e29b-41d4-a716-446655440000' })).toEqual({
      valid: true,
      themeId: '550e8400-e29b-41d4-a716-446655440000',
    });
  });

  it('rejects missing, malformed, and non-object payloads', () => {
    expect(parseThemeIdPayload(null).valid).toBe(false);
    expect(parseThemeIdPayload({}).valid).toBe(false);
    expect(parseThemeIdPayload({ themeId: 'dark' }).valid).toBe(false);
    expect(parseThemeIdPayload({ themeId: 123 }).valid).toBe(false);
  });
});

describe('mapPurchaseThemeError', () => {
  it('maps known purchase_theme RPC errors to safe API error codes', () => {
    expect(mapPurchaseThemeError('THEME_NOT_FOUND')).toEqual({
      code: 'NOT_FOUND',
      message: 'Theme not found',
    });
    expect(mapPurchaseThemeError('ALREADY_OWNED')).toEqual({
      code: 'CONFLICT',
      message: 'You already own this theme',
    });
    expect(mapPurchaseThemeError('INSUFFICIENT_COINS')).toEqual({
      code: 'BAD_REQUEST',
      message: 'Not enough WRCoins',
    });
    expect(mapPurchaseThemeError('unexpected db failure')).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Failed to purchase theme',
    });
  });
});

describe('canActivateTheme', () => {
  it('allows default themes and owned themes, and rejects missing or unowned themes', () => {
    expect(canActivateTheme({ is_default: true }, false)).toBe(true);
    expect(canActivateTheme({ is_default: false }, true)).toBe(true);
    expect(canActivateTheme({ is_default: false }, false)).toBe(false);
    expect(canActivateTheme(null, true)).toBe(false);
  });
});
