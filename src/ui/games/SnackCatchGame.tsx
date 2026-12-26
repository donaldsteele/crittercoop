import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { newSnackCatch, stepSnack } from '../../core/games/snackCatch';
import type { FallingSnack, SnackState } from '../../core/games/snackCatch';
import { GAME_TUNING, SNACK_RULES } from '../../data';
import { drawGameSprite, faceSprite } from '../../render/gameArt';
import type { GameSprite } from '../../render/gameArt';
import { SWAY } from '../../render/habits';
import { drawOverlay } from '../../render/overlays';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { PixelCanvas } from '../components/PixelCanvas';
import { drawBackdrop } from '../components/Scene';
import { STILL_REACH } from '../layout';
import type { GameViewProps } from './GameShell';
import { isSnackKey, snackInput } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const W = SNACK_RULES.fieldW;
const H = SNACK_RULES.fieldH;
const DURATION = GAME_TUNING['snack-catch'].durationMs;
/** The pet stands on this line. A baby's head is near catchY; newSnackCatch lifts the catch line for a taller pet. */
const GROUND_Y = SNACK_RULES.catchY + 10;
/** sizeScale floors at 1, so base 0 draws every baby 16 px wide and every adult 24, centred on what catches. */
const PET_BASE = 0;

/** Field px the pet's art keeps from either side: its reach past the box (1 art px is 1 field px here) and a sway. */
const EDGE_ROOM = STILL_REACH + SWAY;

/** The pet's left edge: centred on petX, but at either end its art (box, reach and sway) stays on the field. */
export function snackPetLeft(petX: number, size: number): number {
  return Math.min(W - size - EDGE_ROOM, Math.max(EDGE_ROOM, Math.round(petX - size / 2)));
}
const SPARKLE_MS = 300;
/** The live region says a plain score change at most this often, or sooner after this many points. */
const SAY_SCORE_MS = 3000;
const SAY_SCORE_POINTS = 5;

/** The score last spoken, and the game time it was spoken at. */
export interface Spoken { at: number; score: number }

/** True when a plain score change is worth announcing: 3 s since the last announcement, or 5 points away from it. */
export function shouldSayScore(last: Spoken, t: number, score: number): boolean {
  if (score === last.score) return false;
  return t - last.at >= SAY_SCORE_MS || Math.abs(score - last.score) >= SAY_SCORE_POINTS;
}

const secondsLeft = (s: SnackState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const spriteOf = (f: FallingSnack): GameSprite => (f.kind === 'snack' ? faceSprite(f.face) : f.kind);

/** Snack Catch: move the pet along the ground to catch falling snacks (and stars), and dodge the pebbles. */
export function SnackCatchGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<SnackState | null>(null);
  if (state.current === null) state.current = newSnackCatch(seed, giveUp, spriteSize(entry.pet, PET_BASE));
  const ended = useRef(false);
  /** Keys held now, and keys pressed since the last step (so a tap between two frames still moves the pet). */
  const held = useRef(new Set<string>());
  const tapped = useRef(new Set<string>());
  const targetX = useRef<number | null>(null);
  const sparkleUntil = useRef(-Infinity);
  const [score, setScore] = useState(0);
  /** The polite live region: each star and pebble, and the score now and then (see shouldSayScore). */
  const [said, setSaid] = useState('');
  const spoken = useRef<Spoken>({ at: 0, score: 0 });
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  useGameKeys(running, {
    down: (key) => {
      if (!isSnackKey(key)) return;
      held.current.add(key);
      tapped.current.add(key);
    },
    up: (key) => held.current.delete(key),
    clear: () => {
      held.current.clear();
      tapped.current.clear();
      targetX.current = null;
    },
  });

  useGameLoop((dt) => {
    const keys = new Set([...held.current, ...tapped.current]);
    tapped.current.clear();
    const next = stepSnack(state.current!, dt, snackInput(keys, targetX.current));
    state.current = next;
    let say: string | null = null;
    for (const e of next.events) {
      if (e.type === 'catch') {
        sfx.play('catch');
      } else if (e.type === 'star') {
        sfx.play('catch');
        sparkleUntil.current = next.t + SPARKLE_MS;
        say = `A star! Score ${next.score}.`;
      } else if (e.type === 'pebble') {
        sfx.play('bump');
        say = `A pebble! Score ${next.score}.`;
      }
    }
    if (say === null && shouldSayScore(spoken.current, next.t, next.score)) say = `Score ${next.score}.`;
    if (say !== null) {
      spoken.current = { at: next.t, score: next.score };
      setSaid(say);
    }
    setScore(next.score);
    props.current.onScore(next.score, secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: next.score, gaveUp: next.gaveUp });
    }
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    drawBackdrop(ctx, W, H, GROUND_Y, 1, s.t, reducedMotion);
    for (const f of s.falling) drawGameSprite(ctx, spriteOf(f), Math.round(f.x - 8), Math.round(f.y - 8), 1);
    const size = spriteSize(entry.pet, PET_BASE);
    const px = snackPetLeft(s.petX, size);
    if (reducedMotion) drawPetStill(ctx, entry, px, GROUND_Y - size, PET_BASE);
    else drawPet(ctx, entry, px, GROUND_Y - size, PET_BASE, s.t, false);
    if (!reducedMotion && s.t < sparkleUntil.current) {
      drawOverlay(ctx, 'sparkle', px - 6, GROUND_Y - size - 4, 1);
      drawOverlay(ctx, 'sparkle', px + size - 2, GROUND_Y - size - 6, 1);
    }
  };

  const pointer = (kind: 'down' | 'move' | 'up', x: number): void => {
    if (kind === 'up') targetX.current = null;
    else if (running) targetX.current = x;
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="snack-live">
        {said}
      </p>
      <PixelCanvas soft width={W} height={H} label={`Snack Catch, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
    </>
  );
}
