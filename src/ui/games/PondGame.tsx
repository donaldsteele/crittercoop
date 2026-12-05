import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { newPond, pondInput, stepPond, zoneNow } from '../../core/games/pond';
import type { PondState } from '../../core/games/pond';
import { KITCHEN_TUNING } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { KitchenViewProps } from './KitchenShell';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = KITCHEN_TUNING.pond.durationMs;
const secondsLeft = (s: PondState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const cellOf = (name: 'fish' | 'bobber'): string => String(GAME_SPRITES.indexOf(name));

interface Look { pos: number; zone: { centre: number; width: number } | null; locked: boolean }
const lookOf = (s: PondState): Look => ({ pos: s.pos, zone: zoneNow(s), locked: s.t < s.lockedUntil });
const pct = (n: number): string => `${(n * 100).toFixed(2)}%`;

/** Cast is Space or Enter. */
const isCastKey = (key: string): boolean => key === ' ' || key === 'Enter';

/**
 * Pond: a bobber sweeps back and forth along the water. When a fish bites, a zone with a fish in it shows on the bar;
 * Cast (Space, Enter or the button) while the bobber is inside it to catch the fish. Casting outside the zone loses a
 * point and locks Cast for a moment. The live region says each bite and each catch.
 */
export function PondGame({ seed, running, reducedMotion, onScore, onEnd }: KitchenViewProps) {
  const state = useRef<PondState | null>(null);
  if (state.current === null) state.current = newPond(seed);
  const ended = useRef(false);
  const [look, setLook] = useState<Look>(() => lookOf(state.current!));
  /** n changes with every message, so the span is replaced and a repeat is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const cast = (): void => {
    if (!running || state.current!.done) return;
    const next = pondInput(state.current!);
    if (next === state.current) return; // locked, or no fish biting
    state.current = next;
    const type = next.events[0]?.type;
    if (type === 'catch') {
      sfx.play('catch');
      say('Caught a fish');
    }
    setLook(lookOf(next));
    props.current.onScore(next.score, secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      if (isCastKey(key) && !repeat) cast();
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepPond(prev, dt);
    state.current = next;
    for (const e of next.events) if (e.type === 'bite') say('Bite!');
    setLook(lookOf(next));
    props.current.onScore(next.score, secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd(next.score);
    }
  }, running);

  const z = look.zone;
  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="pond-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <div class={`pond-water${reducedMotion ? ' still' : ''}${look.locked ? ' locked' : ''}`} aria-hidden="true" data-testid="pond-water">
        {z && (
          <span class="pond-zone" data-testid="pond-zone" style={{ left: pct(z.centre - z.width / 2), width: pct(z.width) }}>
            <span class="game-card-face pond-fish" style={{ '--cell': cellOf('fish') }} />
          </span>
        )}
        <span class="pond-marker" data-testid="pond-marker" style={{ left: pct(look.pos) }}>
          <span class="game-card-face" style={{ '--cell': cellOf('bobber') }} />
        </span>
      </div>
      <button
        type="button"
        class={`pond-cast notch${look.locked ? ' locked' : ''}`}
        aria-label="Cast"
        // A touch or click casts on contact; a keyboard or assistive-tech activation has no pointer, so detail is 0.
        onPointerDown={(e) => {
          if (e.button === 0) cast();
        }}
        onClick={(e) => {
          if (e.detail === 0) cast();
        }}
        // A tap shouldn't leave Cast focused, or the keys (left to a focused control) would go dead.
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (!isCastKey(e.key)) return;
          e.preventDefault();
          if (!e.repeat) cast();
        }}
      >
        Cast
      </button>
    </>
  );
}
