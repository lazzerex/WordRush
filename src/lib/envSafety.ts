const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalHostUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || rawUrl.trim().length === 0) {
    return true;
  }

  try {
    const parsed = new URL(rawUrl);
    return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function assertNonProductionTargets(
  env: Record<string, string | undefined> = process.env
): void {
  if (env.ALLOW_PRODUCTION_TARGET === 'true') {
    return;
  }

  const guardedVars = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'UPSTASH_REDIS_REST_URL',
    'NEXT_PUBLIC_SITE_URL',
    'PLAYWRIGHT_BASE_URL',
  ];

  const remoteTargets = guardedVars.filter((name) => !isLocalHostUrl(env[name]));
  if (remoteTargets.length > 0) {
    throw new Error(
      `Refusing to run against remote targets (${remoteTargets.join(', ')}). Set ALLOW_PRODUCTION_TARGET=true to override.`
    );
  }
}
