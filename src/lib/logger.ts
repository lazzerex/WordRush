type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

const SENSITIVE_KEY_PATTERN =
  /(authorization|cookie|token|secret|password|passwd|api[_-]?key|email|service[_-]?role|credential|private[_-]?key|jwt|bearer)/i;

function activeLevel(): LogLevel {
  const configured = process.env.LOG_LEVEL as LogLevel | undefined;
  if (configured && configured in LEVEL_WEIGHT) return configured;
  if (process.env.NODE_ENV === 'production') {
    return typeof window === 'undefined' ? 'info' : 'warn';
  }
  return 'debug';
}

export function redactSensitiveData(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, seen));
  }

  const redacted: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
    redacted[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? '[REDACTED]'
      : redactSensitiveData(entryValue, seen);
  }
  return redacted;
}

function serialize(value: unknown) {
  return redactSensitiveData(value);
}

function write(level: LogLevel, message: string, data: unknown[]) {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[activeLevel()]) return;

  const method = console[level];

  if (typeof window === 'undefined') {
    method(
      JSON.stringify({
        level,
        message,
        timestamp: new Date().toISOString(),
        ...(data.length > 0 && {
          data: data.length === 1 ? serialize(data[0]) : data.map(serialize),
        }),
      })
    );
    return;
  }

  method(`[${level}] ${message}`, ...data.map(serialize));
}

export const logger = {
  debug: (message: string, ...data: unknown[]) => write('debug', message, data),
  info: (message: string, ...data: unknown[]) => write('info', message, data),
  warn: (message: string, ...data: unknown[]) => write('warn', message, data),
  error: (message: string, ...data: unknown[]) => write('error', message, data),
};
