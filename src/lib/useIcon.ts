import { useEffect, useState } from 'react';
import { bridge, hasBridge } from './api';

/** Resolved icons, shared across mounts so scrolling never re-fetches. */
const cache = new Map<string, string | null>();

const queue: Array<() => void> = [];
let active = 0;
const MAX_ACTIVE = 8;

/**
 * Icon extraction shells out to sips or qlmanage per app. Firing one for every
 * tile at once would spawn hundreds of processes and stall the first paint, so
 * requests drain through a small pool.
 */
function schedule(task: () => Promise<void>) {
  const run = () => {
    active += 1;
    void task().finally(() => {
      active -= 1;
      queue.shift()?.();
    });
  };

  if (active < MAX_ACTIVE) run();
  else queue.push(run);
}

export function useIcon(appPath: string): string | null {
  const [icon, setIcon] = useState<string | null>(() => cache.get(appPath) ?? null);

  useEffect(() => {
    if (cache.has(appPath) || !hasBridge()) return;

    let cancelled = false;
    schedule(async () => {
      try {
        const result = await bridge().icon(appPath);
        cache.set(appPath, result);
        if (!cancelled) setIcon(result);
      } catch {
        cache.set(appPath, null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [appPath]);

  return icon;
}
