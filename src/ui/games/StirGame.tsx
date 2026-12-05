import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { ARROW_NAMES, currentStroke, newStir, ringAt, stepStir, stirInput } from '../../core/games/stir';
import type { Arrow, StirState } from '../../core/games/stir';
import { kitchenTier } from '../../core/kitchen';
import { KITCHEN_TUNING, STIR_RULES as R } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { KitchenViewProps } from './KitchenShell';
import { arrowOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = KITCHEN_TUNING.stir.durationMs;
/** The ring's closing-in below which a press is in the good window (reduced motion shows this as a filled ring). */
const NOW = R.goodMs / R.ringMs;
const secondsLeft = (s: StirState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const cellOf = (name: 'stirPot' | 'stirArrow'): string => String(GAME_SPRITES.indexOf(name));
/** The arrow sprite points up; this turns it to each arrow. */
const TURN = [-90, 0, 90, 180] as const;
const GLYPH = ['←', '↑', '→', '↓'] as const;
const UPCOMING = 3;

interface Look { cur: number; arrow: Arrow | null; ring: number; next: readonly Arrow[]; locked: boolean }
function lookOf(s: StirState): Look {
  const cur = currentStroke(s);
  const arrow = s.strokes[cur]?.arrow ?? null;
  return {
    cur, arrow, ring: arrow === null ? 0 : Math.min(1, Math.max(0, ringAt(s, cur))),
    next: s.strokes.slice(cur + 1, cur + 1 + UPCOMING).map((n) => n.arrow),
    locked: s.t < s.lockedUntil,
  };
}

/**
 * Stir: a pot with the next arrow over it and a ring closing in on it; press that arrow (← ↑ → ↓, W A S D or the
 * buttons) as the ring meets the arrow. The next few arrows queue beside it. A wrong arrow or a stray press locks the
 * arrows for a moment. The live region says each new arrow to stir and, at the end, how the stirring went.
 */
export function StirGame({ seed, running, reducedMotion, onScore, onEnd }: KitchenViewProps) {
  const state = useRef<StirState | null>(null);
  if (state.current === null) state.current = newStir(seed);
  const ended = useRef(false);
  const lastCur = useRef(-1);
  const [look, setLook] = useState<Look>(() => lookOf(state.current!));
  /** n changes with every message, so the span is replaced and a repeat is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  /** Shows the state; the next arrow is announced when it changes (not every frame, not every press). */
  const show = (s: StirState): void => {
    const l = lookOf(s);
    setLook(l);
    if (l.cur !== lastCur.current && l.arrow !== null) say(ARROW_NAMES[l.arrow]);
    lastCur.current = l.cur;
    props.current.onScore(s.score, secondsLeft(s));
  };

  const press = (arrow: Arrow): void => {
    if (!running || state.current!.done) return;
    const prev = state.current!;
    const next = stirInput(prev, arrow);
    state.current = next;
    const type = next.events[0]?.type;
    if (type === 'great' || type === 'good') sfx.play('catch');
    else if (next.lockedUntil !== prev.lockedUntil || type === 'miss') sfx.play('bump');
    show(next);
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const a = arrowOfKey(key);
      if (a !== null && !repeat) press(a);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepStir(prev, dt);
    state.current = next;
    show(next);
    if (next.done && !ended.current) {
      ended.current = true;
      say(['Stirring done', 'Good stirring', 'Great stirring'][kitchenTier('stir', next.score)]!);
      props.current.onEnd(next.score);
    }
  }, running);

  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="stir-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <div class={`stir-stage${reducedMotion ? ' still' : ''}${look.locked ? ' locked' : ''}`} aria-hidden="true" data-testid="stir-stage">
        <span class="game-card-face stir-pot" style={{ '--cell': cellOf('stirPot') }} />
        {look.arrow !== null && (
          <span class="stir-cue" data-testid="stir-cue" data-arrow={look.arrow}>
            <span
              class={`stir-ring${look.ring <= NOW ? ' now' : ''}`}
              data-testid="stir-ring"
              data-now={look.ring <= NOW ? 'true' : 'false'}
              // Under reduced motion the ring holds still; the filled "now" state is the cue.
              style={reducedMotion ? {} : { transform: `scale(${(1 + look.ring * 1.2).toFixed(3)})` }}
            />
            <span class="game-card-face stir-arrow" style={{ '--cell': cellOf('stirArrow'), transform: `rotate(${TURN[look.arrow]}deg)` }} />
          </span>
        )}
        <span class="stir-queue" data-testid="stir-queue">
          {look.next.map((a, i) => (
            <span key={`${look.cur}-${i}`} class="game-card-face stir-next" data-arrow={a} style={{ '--cell': cellOf('stirArrow'), transform: `rotate(${TURN[a]}deg)` }} />
          ))}
        </span>
      </div>
      <div class="stir-pad">
        {ARROW_NAMES.map((name, a) => (
          <button
            key={name}
            type="button"
            class={`stir-btn notch${look.locked ? ' locked' : ''}`}
            aria-label={name}
            // A touch or click stirs on contact for timing; a keyboard activation has no pointer, so detail is 0.
            onPointerDown={(e) => {
              if (e.button === 0) press(a as Arrow);
            }}
            onClick={(e) => {
              if (e.detail === 0) press(a as Arrow);
            }}
            // A tap shouldn't leave the button focused, or the arrow keys (left to a focused control) would go dead.
            onMouseDown={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              const k = arrowOfKey(e.key);
              if (k === null) return;
              e.preventDefault();
              if (!e.repeat) press(k);
            }}
          >
            {GLYPH[a]}
          </button>
        ))}
      </div>
    </>
  );
}
