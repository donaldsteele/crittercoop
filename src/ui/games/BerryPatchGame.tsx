import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { berryPatchInput, bushesNow, newBerryPatch, stepBerryPatch } from '../../core/games/berryPatch';
import type { BerryPatchState } from '../../core/games/berryPatch';
import { BERRY_RULES as R, KITCHEN_TUNING } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { KitchenViewProps } from './KitchenShell';
import { holeOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = KITCHEN_TUNING['berry-patch'].durationMs;
const secondsLeft = (s: BerryPatchState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const cellOf = (name: 'bush' | 'berry' | 'berryGreen'): string => String(GAME_SPRITES.indexOf(name));
const WORD = { grow: 'unripe berry', ripe: 'ripe berry' } as const;

interface Look { fruit: ('grow' | 'ripe' | null)[]; locked: boolean[] }
const lookOf = (s: BerryPatchState): Look => ({ fruit: bushesNow(s), locked: s.lockedUntil.map((u) => s.t < u) });
const sameLook = (a: Look, b: Look): boolean => a.fruit.every((f, i) => f === b.fruit[i]) && a.locked.every((l, i) => l === b.locked[i]);

/**
 * Berry Patch: six bushes in a 2×3 grid, each a real button. One berry at a time grows (green) and then ripens (red).
 * Tap it while it is ripe to score; an unripe berry or an empty bush costs a point and locks that bush briefly. Q W E
 * (top row), A S D (bottom row) or 1 to 6 pick too. The live region says each berry that ripens ("Ripe berry, bush 3").
 */
export function BerryPatchGame({ seed, running, reducedMotion, onScore, onEnd }: KitchenViewProps) {
  const state = useRef<BerryPatchState | null>(null);
  if (state.current === null) state.current = newBerryPatch(seed);
  const ended = useRef(false);
  const [look, setLook] = useState<Look>(() => lookOf(state.current!));
  /** n changes with every message, so the span is replaced and a repeat is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const show = (s: BerryPatchState): void => setLook((prev) => {
    const next = lookOf(s);
    return sameLook(prev, next) ? prev : next;
  });

  const tap = (bush: number): void => {
    if (!running || state.current!.done) return;
    const next = berryPatchInput(state.current!, bush);
    if (next === state.current) return; // locked or out of range
    state.current = next;
    // A wrong tap is quiet: it only costs a point and locks the bush for a moment.
    if (next.events[0]?.type === 'pick') sfx.play('catch');
    show(next);
    props.current.onScore(next.score, secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const b = holeOfKey(key);
      if (b !== null && !repeat) tap(b);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepBerryPatch(prev, dt);
    state.current = next;
    for (const e of next.events) if (e.type === 'ripe') say(`Ripe berry, bush ${e.bush + 1}`);
    show(next); // also catches a lock running out
    props.current.onScore(next.score, secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd(next.score);
    }
  }, running);

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="berry-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <div class="berry-grid" role="group" aria-label="Bushes">
        {Array.from({ length: R.bushes }, (_, b) => {
          const fruit = look.fruit[b] ?? null;
          return (
            <button
              key={b}
              type="button"
              class={`berry-bush notch${reducedMotion ? ' still' : ''}${look.locked[b] ? ' locked' : ''}`}
              aria-label={`Bush ${b + 1}, ${fruit ? WORD[fruit] : 'empty'}`}
              // A touch or click taps on contact; a keyboard or assistive-tech activation has no pointer, so detail is 0.
              onPointerDown={(e) => {
                if (e.button === 0) tap(b);
              }}
              onClick={(e) => {
                if (e.detail === 0) tap(b);
              }}
              // A tap shouldn't leave the bush focused, or the keys (left to a focused control) would go dead.
              onMouseDown={(e) => e.preventDefault()}
              // The bush keys still work when a bush has focus from Tab.
              onKeyDown={(e) => {
                const k = holeOfKey(e.key);
                if (k === null) return;
                e.preventDefault();
                if (!e.repeat) tap(k);
              }}
            >
              <span class="game-card-face" aria-hidden="true" style={{ '--cell': cellOf('bush') }} />
              {fruit && (
                <span
                  key={`${fruit}${b}`}
                  class={`game-card-face berry-fruit ${fruit}`}
                  aria-hidden="true"
                  style={{ '--cell': cellOf(fruit === 'ripe' ? 'berry' : 'berryGreen') }}
                />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
