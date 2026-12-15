import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger, redactSensitiveData } from './logger';

describe('logger', () => {
  beforeEach(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('logs a structured JSON line on the server for each level', () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    logger.info('hello');

    expect(console.info).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String((console.info as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]));
    expect(line).toMatchObject({ level: 'info', message: 'hello' });
    expect(line.timestamp).toEqual(expect.any(String));
  });

  it('serializes Error instances into name/message/stack', () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    const err = new Error('boom');
    logger.error('failed', err);

    const line = JSON.parse(String((console.error as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]));
    expect(line.data).toMatchObject({ name: 'Error', message: 'boom' });
  });

  it('gates out levels below the configured LOG_LEVEL', () => {
    vi.stubEnv('LOG_LEVEL', 'warn');
    logger.debug('should not log');
    logger.info('should not log either');
    logger.warn('should log');

    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('defaults to info level in production when LOG_LEVEL is unset', () => {
    vi.stubEnv('LOG_LEVEL', undefined);
    vi.stubEnv('NODE_ENV', 'production');
    logger.debug('dropped');
    logger.info('kept');

    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledTimes(1);
  });

  it('defaults to debug level outside production when LOG_LEVEL is unset', () => {
    vi.stubEnv('LOG_LEVEL', undefined);
    vi.stubEnv('NODE_ENV', 'test');
    logger.debug('kept');

    expect(console.debug).toHaveBeenCalledTimes(1);
  });

  it('defaults to warn level in browser production when LOG_LEVEL is unset', () => {
    vi.stubGlobal('window', {});
    vi.stubEnv('LOG_LEVEL', undefined);
    vi.stubEnv('NODE_ENV', 'production');
    logger.debug('dropped debug');
    logger.info('dropped info');
    logger.warn('kept warn', { token: 'secret' });

    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith('[warn] kept warn', { token: '[REDACTED]' });
  });

  it('redacts sensitive keys recursively in structured log output', () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    logger.info('request', {
      authorization: 'Bearer abc',
      cookie: 'sb-access-token=xyz',
      user: {
        email: 'alice@example.com',
        password: 'secret-password',
        username: 'alice',
      },
      nested: [{ accessToken: 'tok_123', cronSecret: 's3cr3t', ok: true }],
    });

    const line = JSON.parse(String((console.info as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]));
    expect(line.data).toEqual({
      authorization: '[REDACTED]',
      cookie: '[REDACTED]',
      user: {
        email: '[REDACTED]',
        password: '[REDACTED]',
        username: 'alice',
      },
      nested: [{ accessToken: '[REDACTED]', cronSecret: '[REDACTED]', ok: true }],
    });
  });

  it('handles circular references safely during redaction', () => {
    const obj: Record<string, unknown> = { ok: 1, token: 'secret' };
    obj.self = obj;

    const redacted = redactSensitiveData(obj) as Record<string, unknown>;
    expect(redacted.ok).toBe(1);
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.self).toBe('[Circular]');
  });
});
