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
/** The live region speaks at most once per this many ms of game time. */
const SAY_GAP_MS = 700;

/**
 * One Burrow Bop hole: a real button with the hole art and, when up, the mole or bee. A touch or click bops on contact
 * (pointerdown); a keyboard or assistive-tech activation has no pointer, so its click (detail 0) bops instead. Each
 * hole handles its own pointerdown, so two fingers on two holes both count. Shared by the one- and two-player games.
 */
export function BopHole({ hole, kind, still, onBop, onKeyDown }: {
  hole: number; kind: BopKind | null; still: boolean; onBop(hole: number): void; onKeyDown?(e: KeyboardEvent): void;
}) {
  return (
    <button
      type="button"
      class={`bop-hole notch${still ? ' still' : ''}`}
      aria-label={`Hole ${hole + 1}, ${kind ?? 'empty'}`}
      onPointerDown={(e) => {
        if (e.button === 0) onBop(hole);
      }}
      onClick={(e) => {
        if (e.detail === 0) onBop(hole);
      }}
      // A tap shouldn't leave the hole focused, or the keys (left to a focused control) would go dead.
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
    >
      <span class="game-card-face" aria-hidden="true" style={{ '--cell': cellOf('hole') }} />
      {kind && <span key={`${kind}${hole}`} class="game-card-face bop-critter" aria-hidden="true" style={{ '--cell': cellOf(kind) }} />}
    </button>
  );
}

/**
 * Burrow Bop: six holes in a 2×3 grid, each a real button. Moles and bees pop up and go down again. Bop a mole to
 * score; a bee costs points; an empty bop costs a point and locks that hole briefly. Q W E (top row), A S D (bottom row) or 1 to 6 bop too. The live region briefly says a
 * new pop-up ("Mole 2", "Bee 5"), at most once per 700 ms: the latest pop-up waiting is said when the window opens,
 * unless it has gone by then. Ducking is not announced.
 */
export function BopGame({ seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<BopState | null>(null);
  if (state.current === null) state.current = newBop(seed, giveUp);
  const ended = useRef(false);
  const [up, setUp] = useState<(BopKind | null)[]>(() => holesUp(state.current!));
  /** n changes with every message, so the span is replaced and a repeat ("Mole in 2" twice) is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  /** The latest pop-up not yet said, and when (game time) the last announcement was made. */
  const pending = useRef<{ hole: number; kind: BopKind } | null>(null);
  const lastSayAt = useRef(-Infinity);
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const bop = (hole: number): void => {
    if (!running || state.current!.done) return;
    const { state: next, event } = bopHole(state.current!, hole);
    if (event === 'ignored' || event === 'locked') return;
    state.current = next;
    // An empty bop is quiet: it only costs a point and locks the hole for a moment.
    if (event !== 'empty') sfx.play(event === 'bop' ? 'catch' : 'bump');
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
    for (const e of next.events) if (e.type === 'up') pending.current = { hole: e.hole, kind: e.kind }; // the latest wins
    const p = pending.current;
    if (p && next.t - lastSayAt.current >= SAY_GAP_MS) {
      pending.current = null;
      if (holesUp(next)[p.hole] === p.kind) {
        say(`${cap(p.kind)} ${p.hole + 1}`);
        lastSayAt.current = next.t;
      }
    }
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
        {Array.from({ length: R.holes }, (_, h) => (
          <BopHole
            key={h}
            hole={h}
            kind={up[h] ?? null}
            still={reducedMotion}
            onBop={bop}
            // The hole keys still work when a hole has focus from Tab.
            onKeyDown={(e) => {
              const k = holeOfKey(e.key);
              if (k === null) return;
              e.preventDefault();
              if (!e.repeat) bop(k);
            }}
          />
        ))}
      </div>
    </>
  );
}
