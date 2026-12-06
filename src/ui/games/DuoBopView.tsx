import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { holesUp } from '../../core/games/bop';
import type { BopState } from '../../core/games/bop';
import { duoBopHole, duoBopWinner, newDuoBop, stepDuoBop } from '../../core/games/duo';
import type { DuoBop, Side } from '../../core/games/duo';
import type { Pet } from '../../core/types';
import { BOP_RULES as R, GAME_TUNING } from '../../data';
import { PetStill } from '../components/PetStill';
import { cellOf } from './BopGame';
import type { DuoViewProps } from './DuoMatchView';
import { useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.bop.durationMs;
const secondsLeft = (s: BopState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));

/**
 * One player's half: six holes and their score. The far half is turned upside down with CSS, so its score (last in
 * the DOM) sits at the far edge, facing that player. Each hole bops on its own pointerdown, so two fingers on the
 * two halves both count; a keyboard or assistive-tech activation (a click with detail 0) bops too.
 */
function BopHalf({ pet, board, flipped, reducedMotion, onBop }: {
  pet: Pet; board: BopState; flipped: boolean; reducedMotion: boolean; onBop(hole: number): void;
}) {
  const up = holesUp(board);
  return (
    <section class={`duo-half${flipped ? ' flipped' : ''}`} role="group" aria-label={`${pet.name}'s holes`}>
      <div class="bop-grid">
        {Array.from({ length: R.holes }, (_, h) => {
          const kind = up[h] ?? null;
          return (
            <button
              key={h}
              type="button"
              class={`bop-hole notch${reducedMotion ? ' still' : ''}`}
              aria-label={`Hole ${h + 1}, ${kind ?? 'empty'}`}
              onPointerDown={(e) => {
                if (e.button === 0) onBop(h);
              }}
              onClick={(e) => {
                if (e.detail === 0) onBop(h);
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              <span class="game-card-face" aria-hidden="true" style={{ '--cell': cellOf('hole') }} />
              {kind && <span key={`${kind}${h}`} class="game-card-face bop-critter" aria-hidden="true" style={{ '--cell': cellOf(kind) }} />}
            </button>
          );
        })}
      </div>
      <p class="duo-bop-score">
        <PetStill pet={pet} size="tiny" />
        <strong data-testid="duo-bop-score">{pet.name}: {board.score}</strong>
      </p>
    </section>
  );
}

/**
 * Two-player Burrow Bop, for a phone lying flat between the players: player 2's half on top, upside down, player 1's
 * below. Both boards get the same moles and bees at the same times; the higher score when the timer ends wins.
 */
export function DuoBopView({ players, seed, reducedMotion, onEnd }: DuoViewProps) {
  const state = useRef<DuoBop | null>(null);
  if (state.current === null) state.current = newDuoBop(seed);
  const ended = useRef(false);
  const [, setVersion] = useState(0);
  const end = useRef(onEnd);
  end.current = onEnd;

  useGameLoop((dt) => {
    const prev = state.current!;
    if (ended.current) return;
    const next = stepDuoBop(prev, dt);
    state.current = next;
    if (next.a.events.length || next.b.events.length || secondsLeft(next.a) !== secondsLeft(prev.a)) setVersion((v) => v + 1);
    const w = duoBopWinner(next);
    if (w !== null) {
      ended.current = true;
      end.current(w);
    }
  }, true);

  // The state lives in a ref and each bop updates it at once, so two bops in the same tick both land.
  const bop = (side: Side, hole: number): void => {
    if (ended.current) return;
    const { d, event } = duoBopHole(state.current!, side, hole);
    if (event === 'ignored' || event === 'locked') return;
    state.current = d;
    if (event !== 'empty') sfx.play(event === 'bop' ? 'catch' : 'bump');
    setVersion((v) => v + 1);
  };

  const d = state.current;
  return (
    <section class="duo-bop">
      <BopHalf pet={players[1]} board={d.b} flipped reducedMotion={reducedMotion} onBop={(h) => bop(1, h)} />
      <p class="duo-bop-time">
        {secondsLeft(d.a)}
        <span class="visually-hidden"> seconds left</span>
      </p>
      <BopHalf pet={players[0]} board={d.a} flipped={false} reducedMotion={reducedMotion} onBop={(h) => bop(0, h)} />
    </section>
  );
}
