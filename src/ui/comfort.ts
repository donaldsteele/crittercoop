import { useEffect } from 'preact/hooks';
import type { CoopState } from '../core/types';
import { coop } from './state';

export interface Comfort { big: boolean; contrast: boolean; slow: boolean }
export interface ComfortMedia { contrastMore: boolean; reduceMotion: boolean }

const CONTRAST_QUERY = '(prefers-contrast: more)';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const matches = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;

/** What the phone asks for. False for both where there is no matchMedia. */
export function readMedia(): ComfortMedia {
  return { contrastMore: matches(CONTRAST_QUERY), reduceMotion: matches(MOTION_QUERY) };
}

/** What is on: a stored choice wins; otherwise contrast and slow follow the phone, and big is off. */
export function comfortOf(settings: CoopState['settings'] | undefined, media: ComfortMedia): Comfort {
  const s = settings?.comfort;
  return { big: s?.big ?? false, contrast: s?.contrast ?? media.contrastMore, slow: s?.slow ?? media.reduceMotion };
}

/** Slower games runs a game at 0.7x game time. Scores, medals and spar results never depend on it. */
export const SLOW_GAME_SPEED = 0.7;

export function gameSpeed(): number {
  return comfortOf(coop.peek()?.settings, readMedia()).slow ? SLOW_GAME_SPEED : 1;
}

export function applyComfort(c: Comfort, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('big-text', c.big);
  root.classList.toggle('high-contrast', c.contrast);
  root.classList.toggle('slow-games', c.slow);
}

/** Keep the three classes on <html> in step with the save's comfort choices and the phone's settings. */
export function useComfort(c: CoopState | null): void {
  const comfort = c?.settings.comfort;
  useEffect(() => {
    const apply = (): void => applyComfort(comfortOf(c?.settings, readMedia()));
    apply();
    if (typeof matchMedia !== 'function') return;
    const lists = [matchMedia(CONTRAST_QUERY), matchMedia(MOTION_QUERY)];
    for (const l of lists) l.addEventListener?.('change', apply);
    return () => {
      for (const l of lists) l.removeEventListener?.('change', apply);
    };
  }, [comfort]);
}
