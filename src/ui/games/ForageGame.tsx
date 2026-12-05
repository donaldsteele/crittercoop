import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { forageInput, newForage, stepForage } from '../../core/games/forage';
import type { ForageState, PeekKind } from '../../core/games/forage';
import { FORAGE_RULES as R, KITCHEN_TUNING } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { KitchenViewProps } from './KitchenShell';
import { tuftOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = KITCHEN_TUNING.forage.durationMs;
const secondsLeft = (s: ForageState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const cellOf = (name: 'tuft' | 'mushroom' | 'beetle' | 'thorn'): string => String(GAME_SPRITES.indexOf(name));
const SAY_GAP_MS = 700;
const WORD: Record<PeekKind, string> = { mushroom: 'mushroom', beetle: 'beetle', thorn: 'thorns' };

interface Look { up: (PeekKind | null)[]; locked: boolean[] }
const lookOf = (s: ForageState): Look => ({ up: [...s.up], locked: s.lockedUntil.map((u) => s.t < u) });
const sameLook = (a: Look, b: Look): boolean => a.up.every((f, i) => f === b.up[i]) && a.locked.every((l, i) => l === b.locked[i]);

/**
 * Forage: nine grass tufts in a 3×3 grid, each a real button. Mushrooms and beetles peek out for a moment; tap one
 * before it hides to score (a beetle is worth more and hides sooner). Thorns peek out too: tapping them, or an empty
 * tuft, costs points and locks that tuft briefly. Q W E / A S D / Z X C or 1 to 9 tap too. The live region says peeks, at most one every 0.7 s ("Mushroom, tuft 4").
 */
export function ForageGame({ seed, running, reducedMotion, onScore, onEnd }: KitchenViewProps) {
  const state = useRef<ForageState | null>(null);
  if (state.current === null) state.current = newForage(seed);
  const ended = useRef(false);
  const [look, setLook] = useState<Look>(() => lookOf(state.current!));
  /** n changes with every message, so the span is replaced and a repeat is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  /** The latest peek not yet announced, and when the last announcement was: at most one every SAY_GAP_MS. */
  const pending = useRef<{ cell: number; kind: PeekKind } | null>(null);
  const lastSayAt = useRef(-Infinity);
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const show = (s: ForageState): void => setLook((prev) => {
    const next = lookOf(s);
    return sameLook(prev, next) ? prev : next;
  });

  const tap = (cell: number): void => {
    if (!running || state.current!.done) return;
    const next = forageInput(state.current!, cell);
    if (next === state.current) return; // locked or out of range
    state.current = next;
    // A wrong tap is quiet: it only costs points and locks the tuft for a moment.
    if (next.events[0]?.type === 'hit') sfx.play('catch');
    show(next);
    props.current.onScore(next.score, secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const c = tuftOfKey(key);
      if (c !== null && !repeat) tap(c);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepForage(prev, dt);
    state.current = next;
    for (const e of next.events) if (e.type === 'peek' && e.kind) pending.current = { cell: e.cell, kind: e.kind }; // the latest wins
    const p = pending.current;
    if (p && next.t - lastSayAt.current >= SAY_GAP_MS) {
      pending.current = null;
      if (next.up[p.cell] === p.kind) {
        say(`${WORD[p.kind][0]!.toUpperCase()}${WORD[p.kind].slice(1)}, tuft ${p.cell + 1}`);
        lastSayAt.current = next.t;
      }
    }
    show(next); // also catches a peek hiding and a lock running out
    props.current.onScore(next.score, secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd(next.score);
    }
  }, running);

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="forage-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <div class="forage-grid" role="group" aria-label="Tufts">
        {Array.from({ length: R.tufts }, (_, c) => {
          const kind = look.up[c] ?? null;
          return (
            <button
              key={c}
              type="button"
              class={`forage-tuft notch${reducedMotion ? ' still' : ''}${look.locked[c] ? ' locked' : ''}`}
              aria-label={`Tuft ${c + 1}, ${kind ? WORD[kind] : 'empty'}`}
              // A touch or click taps on contact; a keyboard or assistive-tech activation has no pointer, so detail is 0.
              onPointerDown={(e) => {
                if (e.button === 0) tap(c);
              }}
              onClick={(e) => {
                if (e.detail === 0) tap(c);
              }}
              // A tap shouldn't leave the tuft focused, or the keys (left to a focused control) would go dead.
              onMouseDown={(e) => e.preventDefault()}
              // The tuft keys still work when a tuft has focus from Tab.
              onKeyDown={(e) => {
                const k = tuftOfKey(e.key);
                if (k === null) return;
                e.preventDefault();
                if (!e.repeat) tap(k);
              }}
            >
              <span class="game-card-face" aria-hidden="true" style={{ '--cell': cellOf('tuft') }} />
              {kind && (
                <span
                  key={`${kind}${c}`}
                  class={`game-card-face forage-peek ${kind}`}
                  aria-hidden="true"
                  style={{ '--cell': cellOf(kind) }}
                />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
