export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;
export const PASSWORD_RESET_PATH = '/reset-password';
export const RECOVERY_LINK_INVALID_ERROR = 'recovery_link_invalid';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateResetEmail(
  rawEmail: string
): { valid: true; email: string } | { valid: false; error: string } {
  const email = rawEmail.trim();
  if (!email) {
    return { valid: false, error: 'Please enter your email address.' };
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  return { valid: true, email };
}

export function validateNewPassword(
  password: string,
  confirmPassword: string
): { valid: true } | { valid: false; error: string } {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export function buildPasswordResetRedirectUrl(siteUrl: string): string {
  const base = siteUrl.trim().replace(/\/+$/, '');
  const callbackPath = `/auth/callback?next=${encodeURIComponent(PASSWORD_RESET_PATH)}`;
  return base ? `${base}${callbackPath}` : callbackPath;
}

export function isPasswordRecoveryFlow(nextPath: string, type: string | null): boolean {
  return (
    type === 'recovery' ||
    nextPath === PASSWORD_RESET_PATH ||
    nextPath.startsWith(`${PASSWORD_RESET_PATH}?`)
  );
}
