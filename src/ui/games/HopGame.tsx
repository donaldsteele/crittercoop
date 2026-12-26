import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { newHop, obstacleX, stepHop } from '../../core/games/hop';
import type { HopState } from '../../core/games/hop';
import { GAME_TUNING, HOP_RULES } from '../../data';
import { drawGameSprite } from '../../render/gameArt';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { PixelCanvas } from '../components/PixelCanvas';
import { drawBackdrop } from '../components/Scene';
import type { GameViewProps } from './GameShell';
import { isHopKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const W = HOP_RULES.fieldW;
const H = 96;
const GROUND_Y = HOP_RULES.groundY;
const DURATION = GAME_TUNING.hop.durationMs;
/** sizeScale floors at 1, so base 0 draws every baby 16 px wide (adults 24), centred on its hit box (12 px, adults 18). */
const PET_BASE = 0;
const SPRITE = 16;
/** Logs and rocks fill rows 3..12 of their cell: drawn this far above the ground, they stand on it. */
const ART_BOTTOM = 13;
const SHAKE_MS = 200;
/** The hearts' boxes are 13 px apart, a little less than a soft heart's width: each is drawn at this share of its box, centred, so they keep a gap. */
const HEART_ART = 0.85;
const HEART_INSET = (SPRITE * (1 - HEART_ART)) / 2;
const BLINK_MS = 100;

const secondsLeft = (s: HopState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const bumpText = (n: number): string => (n === 0 ? 'Bump! No hearts left.' : `Bump! ${n} heart${n === 1 ? '' : 's'} left.`);

/** Hop: the pet runs on the spot and hops the logs and rocks coming at it. Three bumps and it's over. */
export function HopGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<HopState | null>(null);
  if (state.current === null) state.current = newHop(seed, giveUp, spriteSize(entry.pet, PET_BASE));
  const ended = useRef(false);
  /** A hop pressed since the last step. */
  const pressed = useRef(false);
  const bumpAt = useRef(-Infinity);
  const [score, setScore] = useState(0);
  /** The polite live region: each pass with the score, each bump with the hearts left, never every frame. */
  const [said, setSaid] = useState('');
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  useGameKeys(running, {
    down: (key, repeat) => {
      if (isHopKey(key) && !repeat) pressed.current = true; // holding the key down doesn't bounce
    },
    clear: () => {
      pressed.current = false;
    },
  });

  useGameLoop((dt) => {
    const next = stepHop(state.current!, dt, pressed.current);
    pressed.current = false;
    state.current = next;
    for (const e of next.events) {
      if (e.type === 'jump') sfx.play('jump');
      else if (e.type === 'pass') setSaid(`Score ${next.score}.`);
      else if (e.type === 'bump') {
        sfx.play('bump');
        bumpAt.current = next.t;
        setSaid(bumpText(next.hearts));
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
    ctx.save();
    if (!reducedMotion && s.t - bumpAt.current < SHAKE_MS) ctx.translate(Math.floor(s.t / 50) % 2 === 0 ? 2 : -2, 0);
    drawBackdrop(ctx, W, H, GROUND_Y, 1, s.t, reducedMotion);
    for (const o of s.schedule) {
      if (o.at > s.t) break; // the schedule is in time order
      const x = obstacleX(o, s.t);
      if (x < -SPRITE) continue;
      drawGameSprite(ctx, o.kind, Math.round(x + HOP_RULES[o.kind].w / 2 - SPRITE / 2), GROUND_Y - ART_BOTTOM, 1);
    }
    const invulnerable = s.t < s.invulnUntil;
    const size = spriteSize(entry.pet, PET_BASE);
    const px = HOP_RULES.petX - size / 2;
    const py = GROUND_Y - size - Math.round(s.y);
    if (reducedMotion) {
      if (invulnerable) ctx.globalAlpha = 0.5;
      drawPetStill(ctx, entry, px, py, PET_BASE);
      ctx.globalAlpha = 1;
    } else if (!invulnerable || Math.floor(s.t / BLINK_MS) % 2 === 0) {
      drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
    }
    ctx.restore();
    // the hearts left, full, then the ones lost, hollow: they differ by shape as well as colour
    for (let i = 0; i < HOP_RULES.hearts; i++) drawGameSprite(ctx, i < s.hearts ? 'heart' : 'heartEmpty', i * 13 + HEART_INSET, -1 + HEART_INSET, HEART_ART);
  };

  const pointer = (kind: 'down' | 'move' | 'up'): void => {
    if (kind === 'down' && running) pressed.current = true;
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="hop-live">
        {said}
      </p>
      <PixelCanvas soft width={W} height={H} label={`Hop, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
    </>
  );
}
