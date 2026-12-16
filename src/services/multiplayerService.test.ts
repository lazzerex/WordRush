import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { createMultiplayerService } from './multiplayerService';

function createMockSupabase() {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(async () => ({ data: null, error: { message: 'not found' } })),
          order: vi.fn(async () => ({ data: [], error: null })),
        })),
      })),
    })),
    auth: {
      getUser: vi.fn(async () => ({ data: { user: null } })),
    },
  } as unknown as SupabaseClient;
}

describe('createMultiplayerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses the service instance for the same shared Supabase client', () => {
    const clientA = createMockSupabase();
    const clientB = createMockSupabase();

    const first = createMultiplayerService(clientA);
    const second = createMultiplayerService(clientA);
    const third = createMultiplayerService(clientB);

    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it('logs fetchMatch diagnostics at debug level rather than info', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});
    const debugSpy = vi.spyOn(logger, 'debug').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});

    const service = createMultiplayerService(createMockSupabase());
    const result = await service.fetchMatch('match-1');

    expect(result).toBeNull();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledWith(
      'fetchMatch debug:',
      expect.objectContaining({ matchId: 'match-1' })
    );
  });
});
