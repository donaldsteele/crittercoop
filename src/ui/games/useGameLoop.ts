import { useEffect, useRef } from 'preact/hooks';
import { clampDt } from '../../core/games/common';

/**
 * Calls `step(dtMs)` every animation frame while `running`. dt comes from the rAF timestamp and is clamped, so a
 * backgrounded tab or a long frame never jumps the game ahead. The first frame after (re)starting has dt 0.
 */
export function useGameLoop(step: (dtMs: number) => void, running: boolean): void {
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last: number | null = null;
    const loop = (ts: number): void => {
      const dt = last === null ? 0 : clampDt(ts - last);
      last = ts;
      stepRef.current(dt);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running]);
}
