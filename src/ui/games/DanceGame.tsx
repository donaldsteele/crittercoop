import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { danceScore, hitLane, newDance, noteY, stepDance } from '../../core/games/dance';
import type { DanceState, Judgement } from '../../core/games/dance';
import { DANCE_RULES as R, GAME_TUNING } from '../../data';
import { drawGameSprite } from '../../render/gameArt';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import type { GameViewProps } from './GameShell';
import { laneOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.dance.durationMs;
const W = R.fieldW;
const H = R.fieldH;
const PET_BASE = 0;
const FLASH_MS = 150;
const LANE_NAMES = ['Left', 'Middle', 'Right'] as const;
const SAY: Record<Judgement, string> = { great: 'Great', good: 'Good', miss: 'Miss' };

const secondsLeft = (s: DanceState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
/** The lane whose column holds canvas x, or null over the pet's side. */
const laneAt = (x: number): number | null => {
  const i = R.laneX.findIndex((lx) => x >= lx && x < lx + R.laneW);
  return i < 0 ? null : i;
};

/**
 * Dance Off: notes fall down three lanes to a hit line, and the pet dances at the side. Keys, the canvas and the
 * three lane buttons all press a lane. The live region says only the latest judgement.
 */
export function DanceGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<DanceState | null>(null);
  if (state.current === null) state.current = newDance(seed, giveUp);
  const ended = useRef(false);
  const flash = useRef<{ lane: number; at: number; type: Judgement } | null>(null);
  const [score, setScore] = useState(0);
  const [said, setSaid] = useState('');
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const press = (lane: number): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = hitLane(state.current!, lane);
    state.current = next;
    if (!event) return; // a stray press: nothing
    flash.current = { lane, at: next.t, type: event.type };
    sfx.play('catch');
    setSaid(SAY[event.type]);
    setScore(danceScore(next));
    props.current.onScore(danceScore(next), secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const lane = laneOfKey(key);
      if (lane !== null && !repeat) press(lane); // holding a key doesn't repeat
    },
  });

  useGameLoop((dt) => {
    const next = stepDance(state.current!, dt);
    state.current = next;
    const last = next.events[next.events.length - 1];
    if (last) setSaid(SAY[last.type]);
    setScore(danceScore(next));
    props.current.onScore(danceScore(next), secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: danceScore(next), gaveUp: next.gaveUp });
    }
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    ctx.fillStyle = '#2a1d2e';
    ctx.fillRect(0, 0, W, H);
    R.laneX.forEach((lx, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#3d2b40' : '#33243a';
      ctx.fillRect(lx, 0, R.laneW, H);
    });
    const f = flash.current;
    if (f && !reducedMotion && s.t - f.at < FLASH_MS) {
      ctx.fillStyle = f.type === 'great' ? '#f7c84a' : '#b4d98a';
      ctx.globalAlpha = 0.4;
      ctx.fillRect(R.laneX[f.lane]!, 0, R.laneW, H);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#fff4e0';
    ctx.fillRect(R.laneX[0]!, R.hitY, R.laneX[2]! + R.laneW - R.laneX[0]!, 1);
    for (let i = 0; i < s.notes.length; i++) {
      const n = s.notes[i]!;
      if (n.at - R.fallMs > s.t) break; // the chart is in time order
      if (s.judged[i] === 'great' || s.judged[i] === 'good') continue;
      const y = noteY(n, s.t);
      if (y > H + 8) continue;
      ctx.globalAlpha = s.judged[i] === 'miss' ? 0.35 : 1;
      drawGameSprite(ctx, 'note', R.laneX[n.lane]! + (R.laneW - 16) / 2, Math.round(y) - 8, 1);
    }
    ctx.globalAlpha = 1;
    const size = spriteSize(entry.pet, PET_BASE);
    const px = R.petX - size / 2;
    const py = R.hitY - size;
    if (reducedMotion) drawPetStill(ctx, entry, px, py, PET_BASE);
    else drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
  };

  const pointer = (kind: 'down' | 'move' | 'up', x: number): void => {
    if (kind !== 'down') return;
    const lane = laneAt(x);
    if (lane !== null) press(lane);
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="dance-live">
        {said}
      </p>
      <PixelCanvas width={W} height={H} label={`Dance Off, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
      <div class="dance-pad">
        {LANE_NAMES.map((name, lane) => (
          <PixelButton
            key={name}
            // A touch or click presses on contact for timing; a keyboard activation has no pointer, so detail is 0.
            onPointerDown={(e) => {
              if (e.button === 0) press(lane);
            }}
            onClick={(e) => {
              if (e.detail === 0) press(lane);
            }}
            // A tap shouldn't leave the button focused, or the arrow keys (left to a focused control) would go dead.
            onMouseDown={(e) => e.preventDefault()}
            // Arrows and A S D still work when a lane button has focus from Tab, which useGameKeys leaves to it.
            onKeyDown={(e) => {
              const k = laneOfKey(e.key);
              if (k === null) return;
              e.preventDefault();
              if (!e.repeat) press(k);
            }}
          >
            {name}
          </PixelButton>
        ))}
      </div>
    </>
  );
}
