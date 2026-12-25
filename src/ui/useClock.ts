import { useEffect, useState } from 'preact/hooks';
import { now, runTick } from './state';

/**
 * The current time, ticking every second while something is due (`dueAt` is finite), and a game tick as soon as it
 * is: an egg hatching or a pet coming home.
 */
export function useClock(dueAt: number): number {
  const [t, setT] = useState(now);
  useEffect(() => {
    if (dueAt === Infinity) return;
    const timer = setInterval(() => {
      const n = now();
      setT(n);
      if (n >= dueAt) void runTick();
    }, 1000);
    return () => clearInterval(timer);
  }, [dueAt]);
  return t;
}
