import { useEffect, useRef } from 'preact/hooks';
import { clampDt } from '../../core/games/common';
import { gameSpeed } from '../comfort';
import { GAME_KEYS, fromControl } from './keys';

/**
 * Calls `step(dtMs)` every animation frame while `running`. dt comes from the rAF timestamp and is clamped, so a
 * backgrounded tab or a long frame never jumps the game ahead. The first frame after (re)starting has dt 0. The speed is read once when the loop starts. While Slower games is on the game gets dt x 0.7.
 */
export function useGameLoop(step: (dtMs: number) => void, running: boolean): void {
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!running) return;
    const speed = gameSpeed();
    let frame = 0;
    let last: number | null = null;
    const loop = (ts: number): void => {
      const dt = last === null ? 0 : clampDt(ts - last);
      last = ts;
      stepRef.current(dt * speed);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running]);
}

export interface GameKeyHandlers {
  /** A key went down (`repeat` for auto-repeat). Letters arrive in lower case, so Shift never changes a key. */
  down(key: string, repeat: boolean): void;
  up?(key: string): void;
  /** Forget held keys: on blur, and when the game pauses or goes away. */
  clear?(): void;
}

/** A letter key in lower case: a key held across Shift then goes up under the same name it went down with. */
export const normaliseKey = (key: string): string => (key.length === 1 ? key.toLowerCase() : key);

/**
 * Window key listeners for a game, live only while `running` (so Space can press Resume when paused). Keys aimed at a
 * focused button or link are left to it. Every GAME_KEYS key otherwise has its default prevented, so Space and the
 * arrows never scroll the page mid-game.
 */
export function useGameKeys(running: boolean, handlers: GameKeyHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!running) return;
    const onDown = (e: KeyboardEvent): void => {
      if (fromControl(e) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (GAME_KEYS.has(e.key)) e.preventDefault();
      ref.current.down(normaliseKey(e.key), e.repeat);
    };
    // Every key up is passed on, even one that went down with a modifier, so nothing stays held.
    const onUp = (e: KeyboardEvent): void => ref.current.up?.(normaliseKey(e.key));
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
