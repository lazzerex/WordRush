import { isLocalHostUrl } from '@/lib/envSafety';
import { logger } from '@/lib/logger';

const REQUIRED_SERVER_ENV_VARS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'CRON_SECRET',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
] as const;

const URL_ENV_VARS = new Set<string>(['NEXT_PUBLIC_SUPABASE_URL', 'UPSTASH_REDIS_REST_URL']);

const PLACEHOLDER_PATTERNS = [
  /^your[_-]/i,
  /^placeholder/i,
  /placeholder\.supabase\.co/i,
  /^changeme$/i,
  /^replace[_-]?me$/i,
  /^<.+>$/,
];

export interface EnvValidationResult {
  valid: boolean;
  missing: string[];
  invalid: string[];
}

export function isPlaceholderEnvValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return true;
  }
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function shouldEnforceStrictEnv(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.STRICT_ENV_VALIDATION === 'true') {
    return true;
  }
  if (
    env.NODE_ENV !== 'production' ||
    env.NEXT_PHASE === 'phase-production-build' ||
    env.CI === 'true'
  ) {
    return false;
  }
  if (env.VERCEL_ENV === 'production') {
    return true;
  }
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  return Boolean(siteUrl && !isLocalHostUrl(siteUrl));
}

export function validateServerEnv(
  env: Record<string, string | undefined> = process.env,
  options?: { strict?: boolean }
): EnvValidationResult {
  const missing: string[] = [];
  const invalid: string[] = [];

  for (const name of REQUIRED_SERVER_ENV_VARS) {
    const raw = env[name];
    if (!raw || raw.trim().length === 0) {
      missing.push(name);
      continue;
    }
    if (isPlaceholderEnvValue(raw)) {
      invalid.push(`${name} (placeholder value)`);
      continue;
    }
    if (URL_ENV_VARS.has(name) && !isValidHttpUrl(raw)) {
      invalid.push(`${name} (invalid URL)`);
    }
  }

  if (missing.length === 0 && invalid.length === 0) {
    return { valid: true, missing, invalid };
  }

  const strict = options?.strict ?? shouldEnforceStrictEnv(env);
  const parts: string[] = [];
  if (missing.length > 0) {
    parts.push(`missing: ${missing.join(', ')}`);
  }
  if (invalid.length > 0) {
    parts.push(`invalid: ${invalid.join(', ')}`);
  }
  const message = `Server environment validation failed (${parts.join('; ')})`;

  if (strict) {
    logger.error(message, { missing, invalid });
    throw new Error(message);
  }

  logger.warn(message, { missing, invalid });
  return { valid: false, missing, invalid };
}
