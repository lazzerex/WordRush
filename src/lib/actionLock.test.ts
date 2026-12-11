import { describe, expect, it } from 'vitest';
import { createSynchronousActionLock } from './actionLock';

describe('createSynchronousActionLock', () => {
  it('allows only one in-flight action at a time', async () => {
    const lock = createSynchronousActionLock();
    let releaseFirst: (() => void) | undefined;
    let calls = 0;

    const first = lock.run(async () => {
      calls += 1;
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      return 'first';
    });

    expect(lock.isLocked()).toBe(true);

    const second = await lock.run(async () => {
      calls += 1;
      return 'second';
    });

    expect(second).toBeUndefined();
    expect(calls).toBe(1);

    releaseFirst?.();
    await expect(first).resolves.toBe('first');
    expect(lock.isLocked()).toBe(false);

    const third = await lock.run(async () => {
      calls += 1;
      return 'third';
    });
    expect(third).toBe('third');
    expect(calls).toBe(2);
  });

  it('releases the lock if the action throws', async () => {
    const lock = createSynchronousActionLock();

    await expect(
      lock.run(async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');

    expect(lock.isLocked()).toBe(false);
  });

  it('can be manually reset', () => {
    const lock = createSynchronousActionLock();
    void lock.run(() => new Promise<void>(() => {}));
    expect(lock.isLocked()).toBe(true);
    lock.reset();
    expect(lock.isLocked()).toBe(false);
  });
});
