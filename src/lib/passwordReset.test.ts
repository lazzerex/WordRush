import { describe, expect, it } from 'vitest';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_RESET_PATH,
  buildPasswordResetRedirectUrl,
  isPasswordRecoveryFlow,
  validateNewPassword,
  validateResetEmail,
} from './passwordReset';

describe('passwordReset helpers', () => {
  it('validates and trims reset email addresses', () => {
    expect(validateResetEmail('  user@example.com  ')).toEqual({
      valid: true,
      email: 'user@example.com',
    });
    expect(validateResetEmail('   ')).toEqual({
      valid: false,
      error: 'Please enter your email address.',
    });
    expect(validateResetEmail('not-an-email')).toEqual({
      valid: false,
      error: 'Please enter a valid email address.',
    });
    expect(validateResetEmail(`${'a'.repeat(245)}@example.com`)).toEqual({
      valid: false,
      error: 'Please enter a valid email address.',
    });
  });

  it('validates new password length bounds and confirmation match', () => {
    expect(validateNewPassword('abc12', 'abc12')).toEqual({
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    });
    const overMax = 'a'.repeat(MAX_PASSWORD_LENGTH + 1);
    expect(validateNewPassword(overMax, overMax)).toEqual({
      valid: false,
      error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`,
    });
    expect(validateNewPassword('secret123', 'secret456')).toEqual({
      valid: false,
      error: 'Passwords do not match.',
    });
    expect(validateNewPassword('secret123', 'secret123')).toEqual({ valid: true });
  });

  it('builds normalized password reset callback URLs', () => {
    expect(buildPasswordResetRedirectUrl('https://wordrush-io.vercel.app/')).toBe(
      'https://wordrush-io.vercel.app/auth/callback?next=%2Freset-password'
    );
    expect(buildPasswordResetRedirectUrl('  https://wordrush-io.vercel.app///  ')).toBe(
      'https://wordrush-io.vercel.app/auth/callback?next=%2Freset-password'
    );
    expect(buildPasswordResetRedirectUrl('')).toBe('/auth/callback?next=%2Freset-password');
  });

  it('detects password recovery callback flows from type or next path', () => {
    expect(isPasswordRecoveryFlow('/account', 'recovery')).toBe(true);
    expect(isPasswordRecoveryFlow(PASSWORD_RESET_PATH, null)).toBe(true);
    expect(isPasswordRecoveryFlow('/reset-password?from=email', null)).toBe(true);
    expect(isPasswordRecoveryFlow('/account', null)).toBe(false);
    expect(isPasswordRecoveryFlow('/reset-password-other', null)).toBe(false);
  });
});
