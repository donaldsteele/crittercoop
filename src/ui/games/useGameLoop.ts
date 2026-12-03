import { useEffect, useRef } from 'preact/hooks';
import { clampDt } from '../../core/games/common';
import { GAME_KEYS, fromControl } from './keys';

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

export interface GameKeyHandlers {
  /** A key went down (`repeat` for auto-repeat). Return true if the game reads it, so its scroll is cancelled. */
  down(key: string, repeat: boolean): boolean;
  up?(key: string): void;
  /** Forget held keys: on blur, and when the game pauses or goes away. */
  clear?(): void;
}

/**
 * Window key listeners for a game, live only while `running` (so Space can press Resume when paused). Keys aimed at a
 * focused button or link are left to it, and only GAME_KEYS have their default prevented.
 */
export function useGameKeys(running: boolean, handlers: GameKeyHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!running) return;
    const onDown = (e: KeyboardEvent): void => {
      if (fromControl(e) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (ref.current.down(e.key, e.repeat) && GAME_KEYS.has(e.key)) e.preventDefault();
    };
    const onUp = (e: KeyboardEvent): void => ref.current.up?.(e.key);
    const onBlur = (): void => ref.current.clear?.();
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      ref.current.clear?.();
    };
  }, [running]);
}
