import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { PAD_NAMES, copyScore, litPad, newCopy, pressPad, stepCopy } from '../../core/games/copy';
import type { CopyState } from '../../core/games/copy';
import { COPY_RULES as R, GAME_TUNING } from '../../data';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { drawCopyLight, drawGameField } from '../../render/soft/softGameArt';
import { PixelCanvas } from '../components/PixelCanvas';
import type { GameViewProps } from './GameShell';
import { padOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.copy.durationMs;
const W = 120;
const H = 56;
const PET_BASE = 0;
export const PAD_COLOURS = ['#8fbf6a', '#9a8ae0', '#f7c84a', '#e46a8c'] as const;

const secondsLeft = (s: CopyState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));

/**
 * Copy Me: four coloured pads (Leaf, Sky, Sun, Rose) light up in a sequence while the pet plays them. Then the player
 * repeats it with the pads, 1 2 3 4 or the arrows. Presses are ignored during the show. The live region names each pad
 * as it lights, so the game can be played without sight.
 */
export function CopyGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<CopyState | null>(null);
  if (state.current === null) state.current = newCopy(seed, giveUp);
  const ended = useRef(false);
  const [lit, setLit] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  /** n changes with every message, so the span is replaced and a repeat ("Leaf, Leaf") is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const finish = (s: CopyState): void => {
    if (!s.done || ended.current) return;
    ended.current = true;
    props.current.onEnd({ score: copyScore(s), gaveUp: s.gaveUp });
  };

  const press = (pad: number): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = pressPad(state.current!, pad);
    if (event === 'ignored') return;
    state.current = next;
    sfx.play(event === 'wrong' || event === 'over' ? 'bump' : 'catch');
    if (event === 'round') say(`Round ${next.round - 1} done`);
    else if (event === 'wrong') say('Oops, watch again');
    else if (event === 'over') say('Game over');
    setScore(copyScore(next));
    props.current.onScore(copyScore(next), secondsLeft(next));
    finish(next);
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const p = padOfKey(key);
      if (p !== null && !repeat) press(p);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepCopy(prev, dt);
    state.current = next;
    for (const e of next.events) {
      if (e.type === 'watch') say('Watch');
      else if (e.type === 'lit') say(PAD_NAMES[e.pad]!);
      else say('Your turn');
    }
    setLit(litPad(next));
    props.current.onScore(copyScore(next), secondsLeft(next));
    finish(next);
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    const l = litPad(s);
    // the music room: a cream wall, the floor from y 46, a warm pool of light where the pet plays
    drawGameField(ctx, 'copy', W, H, s.t, reducedMotion);
    const size = spriteSize(entry.pet, PET_BASE);
    const px = Math.round((W - size) / 2);
    // the pet "plays" the pad: a light in the pad's colour over its head, and a little hop (none under reduced motion)
    const hop = l !== null && !reducedMotion ? 2 : 0;
    const py = 50 - size - hop;
    if (l !== null) drawCopyLight(ctx, W / 2 - 6, 4, 12, PAD_COLOURS[l]!);
    if (reducedMotion) drawPetStill(ctx, entry, px, py, PET_BASE);
    else drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
  };

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="copy-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <PixelCanvas soft width={W} height={H} label={`Copy Me, score ${score}`} class="game-canvas notch" draw={draw} />
      <div class="copy-grid" role="group" aria-label="Pads">
        {PAD_NAMES.map((name, i) => (
          <button
            key={name}
            type="button"
            class={`copy-pad notch${lit === i ? ' lit' : ''}`}
            style={{ '--pad': PAD_COLOURS[i] }}
            onClick={() => press(i)}
            // A tap shouldn't leave the pad focused, or the keys (left to a focused control) would go dead.
            onMouseDown={(e) => e.preventDefault()}
            // The pad keys still work, and the arrows never scroll, when a pad has focus from Tab.
            onKeyDown={(e) => {
              const p = padOfKey(e.key);
              if (p === null) return;
              e.preventDefault();
              if (!e.repeat) press(p);
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </>
  );
}
