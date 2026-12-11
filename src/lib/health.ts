export type DependencyStatus = 'ok' | 'error' | 'timeout' | 'unconfigured';
type ProbeStatus = Exclude<DependencyStatus, 'unconfigured'>;

export interface ProbeOutcome {
  status: ProbeStatus;
  latencyMs: number;
}

export interface ReadinessResult {
  status: 'ok' | 'degraded';
  httpStatus: 200 | 503;
  checks: {
    supabase: ProbeStatus;
    redis: DependencyStatus;
  };
}

export async function probeWithTimeout(
  probe: () => Promise<boolean>,
  timeoutMs: number = 2000
): Promise<ProbeOutcome> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const probePromise: Promise<ProbeStatus> = probe()
      .then<ProbeStatus>((healthy) => (healthy ? 'ok' : 'error'))
      .catch<ProbeStatus>(() => 'error');
    const timeoutPromise = new Promise<ProbeStatus>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });

    const result = await Promise.race<ProbeStatus>([probePromise, timeoutPromise]);

    return {
      status: result,
      latencyMs: Date.now() - start,
    };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function checkReadiness(
  probes: {
    supabase: () => Promise<boolean>;
    redis?: (() => Promise<boolean>) | null;
  },
  timeoutMs: number = 2000
): Promise<ReadinessResult> {
  const [supabaseProbe, redisProbe] = await Promise.all([
    probeWithTimeout(probes.supabase, timeoutMs),
    probes.redis ? probeWithTimeout(probes.redis, timeoutMs) : Promise.resolve(null),
  ]);

  const supabaseStatus = supabaseProbe.status;
  const redisStatus: DependencyStatus = redisProbe ? redisProbe.status : 'unconfigured';
  const healthy =
    supabaseStatus === 'ok' && (redisStatus === 'ok' || redisStatus === 'unconfigured');

  return {
    status: healthy ? 'ok' : 'degraded',
    httpStatus: healthy ? 200 : 503,
    checks: {
      supabase: supabaseStatus,
      redis: redisStatus,
    },
  };
}
