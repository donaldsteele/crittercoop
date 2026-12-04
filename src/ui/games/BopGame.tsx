import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { bopHole, bopScore, holesUp, newBop, stepBop } from '../../core/games/bop';
import type { BopKind, BopState } from '../../core/games/bop';
import { BOP_RULES as R, GAME_TUNING } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { GameViewProps } from './GameShell';
import { holeOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.bop.durationMs;
const secondsLeft = (s: BopState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const cellOf = (name: 'mole' | 'bee' | 'hole'): string => String(GAME_SPRITES.indexOf(name));
const cap = (kind: BopKind): string => (kind === 'mole' ? 'Mole' : 'Bee');

/**
 * Burrow Bop: six holes in a 2×3 grid, each a real button. Moles and bees pop up and go down again. Bop a mole to
 * score; a bee costs points. Q W E (top row), A S D (bottom row) or 1 to 6 bop too. The live region briefly says each
 * new pop-up ("Mole in 2"); ducking is not announced.
 */
export function BopGame({ seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<BopState | null>(null);
  if (state.current === null) state.current = newBop(seed, giveUp);
  const ended = useRef(false);
  const [up, setUp] = useState<(BopKind | null)[]>(() => holesUp(state.current!));
  /** n changes with every message, so the span is replaced and a repeat ("Mole in 2" twice) is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const bop = (hole: number): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = bopHole(state.current!, hole);
    if (event === 'ignored' || event === 'empty') return;
    state.current = next;
    sfx.play(event === 'bop' ? 'catch' : 'bump');
    setUp(holesUp(next));
    props.current.onScore(bopScore(next), secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const h = holeOfKey(key);
      if (h !== null && !repeat) bop(h);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepBop(prev, dt);
    state.current = next;
    const pops = next.events.flatMap((e) => (e.type === 'up' ? [`${cap(e.kind)} in ${e.hole + 1}`] : []));
    if (pops.length) say(pops.join(', '));
    if (next.events.length) setUp(holesUp(next));
    props.current.onScore(bopScore(next), secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: bopScore(next), gaveUp: next.gaveUp });
    }
  }, running);

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="bop-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <div class="bop-grid" role="group" aria-label="Holes">
        {Array.from({ length: R.holes }, (_, h) => {
          const kind = up[h] ?? null;
          return (
            <button
              key={h}
              type="button"
              class={`bop-hole notch${reducedMotion ? ' still' : ''}`}
              aria-label={`Hole ${h + 1}, ${kind ?? 'empty'}`}
              onClick={() => bop(h)}
              // A tap shouldn't leave the hole focused, or the keys (left to a focused control) would go dead.
              onMouseDown={(e) => e.preventDefault()}
              // The hole keys still work when a hole has focus from Tab.
              onKeyDown={(e) => {
                const k = holeOfKey(e.key);
                if (k === null) return;
                e.preventDefault();
                if (!e.repeat) bop(k);
              }}
            >
              <span class="game-card-face" aria-hidden="true" style={{ '--cell': cellOf('hole') }} />
              {kind && <span key={`${kind}${h}`} class="game-card-face bop-critter" aria-hidden="true" style={{ '--cell': cellOf(kind) }} />}
            </button>
          );
        })}
      </div>
    </>
  );
}
