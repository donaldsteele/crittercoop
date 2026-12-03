import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { newSnackCatch, stepSnack } from '../../core/games/snackCatch';
import type { FallingSnack, SnackState } from '../../core/games/snackCatch';
import { GAME_TUNING, SNACK_RULES } from '../../data';
import { drawGameSprite, faceSprite } from '../../render/gameArt';
import type { GameSprite } from '../../render/gameArt';
import { drawOverlay } from '../../render/overlays';
import { drawPet, drawPetStill } from '../../render/petRenderer';
import { PixelCanvas } from '../components/PixelCanvas';
import { drawBackdrop } from '../components/Scene';
import type { GameViewProps } from './GameShell';
import { isSnackKey, snackInput } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const W = SNACK_RULES.fieldW;
const H = SNACK_RULES.fieldH;
const DURATION = GAME_TUNING['snack-catch'].durationMs;
/** The pet stands on this line; its head is at catchY, where snacks are caught. */
const GROUND_Y = SNACK_RULES.catchY + 10;
/** sizeScale floors at 1, so base 0 draws every pet 16 px wide: what you see is what catches. */
const PET_BASE = 0;
const PET = 16;
const SPARKLE_MS = 300;

const secondsLeft = (s: SnackState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const spriteOf = (f: FallingSnack): GameSprite => (f.kind === 'snack' ? faceSprite(f.face) : f.kind);

/** Snack Catch: move the pet along the ground to catch falling snacks (and stars), and dodge the pebbles. */
export function SnackCatchGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<SnackState | null>(null);
  if (state.current === null) state.current = newSnackCatch(seed, giveUp);
  const ended = useRef(false);
  /** Keys held now, and keys pressed since the last step (so a tap between two frames still moves the pet). */
  const held = useRef(new Set<string>());
  const tapped = useRef(new Set<string>());
  const targetX = useRef<number | null>(null);
  const sparkleUntil = useRef(-Infinity);
  const [score, setScore] = useState(0);
  /** The polite live region: catches, stars and pebbles with the new score, never every frame. */
  const [said, setSaid] = useState('');
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  useGameKeys(running, {
    down: (key) => {
      if (!isSnackKey(key)) return false;
      held.current.add(key);
      tapped.current.add(key);
      return true;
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
    for (const e of next.events) {
      if (e.type === 'catch') {
        sfx.play('catch');
        setSaid(`Caught! Score ${next.score}.`);
      } else if (e.type === 'star') {
        sfx.play('catch');
        sparkleUntil.current = next.t + SPARKLE_MS;
        setSaid(`A star! Score ${next.score}.`);
      } else if (e.type === 'pebble') {
        sfx.play('bump');
        setSaid(`A pebble! Score ${next.score}.`);
      }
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
    const px = Math.round(s.petX - PET / 2);
    if (reducedMotion) drawPetStill(ctx, entry, px, GROUND_Y - PET, PET_BASE);
    else drawPet(ctx, entry, px, GROUND_Y - PET, PET_BASE, s.t, false);
    if (!reducedMotion && s.t < sparkleUntil.current) {
      drawOverlay(ctx, 'sparkle', px - 6, GROUND_Y - PET - 4, 1);
      drawOverlay(ctx, 'sparkle', px + PET - 2, GROUND_Y - PET - 6, 1);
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
      <PixelCanvas width={W} height={H} label={`Snack Catch, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
    </>
  );
}
