import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { dropRock, newStack, rocksLanded, stackScore, stepStack } from '../../core/games/stack';
import type { Block, StackState } from '../../core/games/stack';
import { GAME_TUNING, STACK_RULES as R } from '../../data';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { PixelCanvas } from '../components/PixelCanvas';
import type { GameViewProps } from './GameShell';
import { isDropKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.stack.durationMs;
const W = R.fieldW;
const H = R.fieldH;
const PET_BASE = 0;
const SHAKE_MS = 200;
/** The swinging rock hangs this far above the top of the stack. */
const HOVER = 6;
const TONES = ['#8f8a9c', '#a39eaf', '#7d7889'] as const;
const OUTLINE = '#463f52';

const secondsLeft = (s: StackState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));

/** Top edge of the stack's top rock before the camera, and how far the camera moves the picture down. */
const topOf = (n: number): number => H - R.rockH * n;
const cameraOf = (n: number): number => Math.max(0, R.topY - topOf(n));

/** A filled bar with a dark outline and clipped corners, in whole pixels. */
function drawRock(ctx: CanvasRenderingContext2D, b: Block, y: number, tone: string): void {
  const x = Math.round(b.x);
  const w = Math.max(1, Math.round(b.w));
  const h = R.rockH;
  if (w < 4) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = tone;
  ctx.fillRect(x + 2, y + 1, w - 4, h - 2);
  ctx.fillRect(x + 1, y + 2, w - 2, h - 4);
}

/**
 * Rock Stack: a rock swings above the stack; Space, ↓, Enter or a tap drops it. The overhang is trimmed, a miss ends
 * the game, and the camera follows the top of the stack. The pet cheers beside the base. The live region says only
 * each drop's result.
 */
export function StackGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<StackState | null>(null);
  if (state.current === null) state.current = newStack(seed, giveUp);
  const ended = useRef(false);
  const missAt = useRef(-Infinity);
  const [score, setScore] = useState(0);
  /** n changes with every message, so the span is replaced and a repeat is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const finish = (s: StackState): void => {
    if (!s.done || ended.current) return;
    ended.current = true;
    props.current.onEnd({ score: stackScore(s), gaveUp: s.gaveUp });
  };

  const drop = (): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = dropRock(state.current!);
    if (event === 'ignored') return;
    state.current = next;
    const n = rocksLanded(next);
    if (event === 'miss') {
      sfx.play('bump');
      missAt.current = next.t;
      say(`Missed. ${n} rock${n === 1 ? '' : 's'}`);
    } else {
      sfx.play('catch');
      say(event === 'perfect' ? `Perfect! Rock ${n}` : `Rock ${n} landed, ${Math.round(next.stack[n]!.w)} wide`);
    }
    setScore(stackScore(next));
    props.current.onScore(stackScore(next), secondsLeft(next));
    finish(next);
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      if (isDropKey(key) && !repeat) drop(); // holding the key doesn't drop rock after rock
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) {
      finish(prev);
      return;
    }
    const next = stepStack(prev, dt);
    state.current = next;
    props.current.onScore(stackScore(next), secondsLeft(next));
    finish(next);
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    ctx.fillStyle = '#d9e6ee';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (!reducedMotion && s.t - missAt.current < SHAKE_MS) ctx.translate(Math.floor(s.t / 50) % 2 === 0 ? 2 : -2, 0);
    const cam = cameraOf(s.stack.length);
    ctx.translate(0, cam);
    ctx.fillStyle = '#9bbf7a';
    ctx.fillRect(0, H - 2, W, 2 + 200); // the ground, which scrolls away with the camera
    s.stack.forEach((b, i) => drawRock(ctx, b, topOf(i + 1), TONES[i % TONES.length]!));
    if (!s.done) drawRock(ctx, s.rock, topOf(s.stack.length) - R.rockH - HOVER, TONES[s.stack.length % TONES.length]!);
    const size = spriteSize(entry.pet, PET_BASE);
    const px = 4;
    const py = H - size;
    if (reducedMotion) drawPetStill(ctx, entry, px, py, PET_BASE);
    else drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
    ctx.restore();
  };

  const pointer = (kind: 'down' | 'move' | 'up'): void => {
    if (kind === 'down') drop();
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="stack-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <PixelCanvas width={W} height={H} label={`Rock Stack, ${rocksLanded(state.current)} rocks, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
    </>
  );
}
