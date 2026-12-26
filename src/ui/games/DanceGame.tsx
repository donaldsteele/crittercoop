import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { LANE_W, danceScore, hitLane, laneOfX, newDance, noteY, stepDance } from '../../core/games/dance';
import type { DanceState, Judgement } from '../../core/games/dance';
import { DANCE_RULES as R, GAME_TUNING } from '../../data';
import { drawGameSprite } from '../../render/gameArt';
import { SWAY } from '../../render/habits';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { drawDanceFlash, drawDanceTargets, drawGameField } from '../../render/soft/softGameArt';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { STILL_REACH } from '../layout';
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

/** Field px kept clear between the pet's box and the field's right edge: the soft art's reach and a sway. */
const EDGE_ROOM = STILL_REACH + SWAY;

/** The left of the pet's box: in the bottom right corner, below the hit line, its art clear of the field's edge. */
export function dancePetLeft(size: number): number {
  return W - size - EDGE_ROOM;
}

/**
 * Dance Off: notes fall down three lanes (each above its button) to a hit line, and the pet dances below it, in the
 * bottom right corner. Keys, the canvas and the
 * three lane buttons all press a lane. The live region says only the latest judgement.
 */
export function DanceGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<DanceState | null>(null);
  if (state.current === null) state.current = newDance(seed, giveUp);
  const ended = useRef(false);
  const flash = useRef<{ lane: number; at: number; type: Judgement } | null>(null);
  const [score, setScore] = useState(0);
  /** n changes with every message, so the span is replaced and a repeat ("Great", "Great") is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const press = (lane: number): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = hitLane(state.current!, lane);
    state.current = next;
    if (!event) return; // a stray press: nothing to show (it locks the lanes for a moment)
    flash.current = { lane, at: next.t, type: event.type };
    sfx.play(event.type === 'miss' ? 'bump' : 'catch');
    say(SAY[event.type]);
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
    const prev = state.current!;
    if (prev.done) return; // already reported
    const next = stepDance(prev, dt);
    state.current = next;
    const last = next.events[next.events.length - 1];
    if (last) say(SAY[last.type]);
    setScore(danceScore(next));
    props.current.onScore(danceScore(next), secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: danceScore(next), gaveUp: next.gaveUp });
    }
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    // the stage: three lanes down to the hit line, lamps over it, boards below
    drawGameField(ctx, 'dance', W, H, s.t, reducedMotion);
    const f = flash.current;
    if (f && !reducedMotion && s.t - f.at < FLASH_MS) drawDanceFlash(ctx, f.lane * LANE_W, 0, LANE_W, H, f.type === 'great' ? '#f7c84a' : '#9ccf6e');
    // the missed notes, faint, falling on behind the pet; the pet; the target rings over it (a big pet would hide the
    // right one); and the notes still to play over them all
    const notes = (missed: boolean): void => {
      for (let i = 0; i < s.notes.length; i++) {
        const n = s.notes[i]!;
        if (n.at - R.fallMs > s.t) break; // the chart is in time order
        if ((s.judged[i] === 'miss') !== missed || s.judged[i] === 'great' || s.judged[i] === 'good') continue;
        const y = noteY(n, s.t);
        if (y > H + 8) continue;
        drawGameSprite(ctx, 'note', n.lane * LANE_W + (LANE_W - 16) / 2, Math.round(y) - 8, 1);
      }
    };
    ctx.globalAlpha = 0.35;
    notes(true);
    ctx.globalAlpha = 1;
    const size = spriteSize(entry.pet, PET_BASE);
    const px = dancePetLeft(size); // below the hit line, in the right corner, clear of the note paths
    const py = H - size;
    if (reducedMotion) drawPetStill(ctx, entry, px, py, PET_BASE);
    else drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
    drawDanceTargets(ctx, W, H);
    notes(false);
  };

  const pointer = (kind: 'down' | 'move' | 'up', x: number): void => {
    if (kind === 'down') press(laneOfX(x));
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="dance-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <PixelCanvas soft width={W} height={H} label={`Dance Off, score ${score}`} class="game-canvas notch" draw={draw} onPointer={pointer} />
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
