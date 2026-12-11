import type { ApiErrorCode } from '@/lib/apiHandler';
import { isValidUuid } from '@/lib/chat';

export function parseThemeIdPayload(
  body: unknown
): { valid: true; themeId: string } | { valid: false; error: string } {
  const themeId =
    body && typeof body === 'object' ? (body as Record<string, unknown>).themeId : undefined;

  if (!isValidUuid(themeId)) {
    return { valid: false, error: 'Valid themeId is required' };
  }

  return { valid: true, themeId };
}

export function mapPurchaseThemeError(errorMessage: string | undefined): {
  code: ApiErrorCode;
  message: string;
} {
  if (!errorMessage) {
    return { code: 'INTERNAL_ERROR', message: 'Failed to purchase theme' };
  }
  if (errorMessage.includes('THEME_NOT_FOUND')) {
    return { code: 'NOT_FOUND', message: 'Theme not found' };
  }
  if (errorMessage.includes('PROFILE_NOT_FOUND')) {
    return { code: 'NOT_FOUND', message: 'User profile not found' };
  }
  if (errorMessage.includes('ALREADY_OWNED') || errorMessage.includes('23505')) {
    return { code: 'CONFLICT', message: 'You already own this theme' };
  }
  if (errorMessage.includes('INSUFFICIENT_COINS')) {
    return { code: 'BAD_REQUEST', message: 'Not enough WRCoins' };
  }
  return { code: 'INTERNAL_ERROR', message: 'Failed to purchase theme' };
}

export function canActivateTheme(
  theme: { is_default?: boolean | null } | null,
  hasUserThemeRow: boolean
): boolean {
  if (!theme) {
    return false;
  }
  return Boolean(theme.is_default) || hasUserThemeRow;
}
