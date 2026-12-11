export interface SynchronousActionLock {
  isLocked: () => boolean;
  run: <T>(action: () => Promise<T>) => Promise<T | undefined>;
  reset: () => void;
}

export function createSynchronousActionLock(): SynchronousActionLock {
  let locked = false;

  return {
    isLocked: () => locked,
    run: async <T>(action: () => Promise<T>): Promise<T | undefined> => {
      if (locked) {
        return undefined;
      }
      locked = true;
      try {
        return await action();
      } finally {
        locked = false;
      }
    },
    reset: () => {
      locked = false;
    },
  };
}
