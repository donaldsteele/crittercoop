import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { duoFlip, duoMatchWinner, newDuoMatch, stepDuoMatch } from '../../core/games/duo';
import type { DuoMatch, Side } from '../../core/games/duo';
import type { Pet } from '../../core/types';
import { SNACK_FACES } from '../../data';
import { PetStill } from '../components/PetStill';
import { faceSprite } from '../../render/gameArt';
import { GameFace } from './GameFace';
import { useGameLoop } from './useGameLoop';

/** What every two-player game view takes: the two players' pets and names (player 1 first), a seed, and where the result goes. */
export interface DuoViewProps {
  players: readonly [Pet, Pet];
  /** The names to show; two pets with the same name carry their coop (see `sideNames`). */
  names: readonly [string, string];
  seed: number;
  reducedMotion: boolean;
  onEnd(winner: Side | 'draw'): void;
}

const pairsText = (n: number): string => `${n} ${n === 1 ? 'pair' : 'pairs'}`;

/** Two-player Match: one board, turns pass on a miss. The current player's pet and name sit on top, with both pair counts. */
export function DuoMatchView({ players, names, seed, reducedMotion, onEnd }: DuoViewProps) {
  const state = useRef<DuoMatch | null>(null);
  if (state.current === null) state.current = newDuoMatch(seed);
  const ended = useRef(false);
  const [, setVersion] = useState(0);
  const end = useRef(onEnd);
  end.current = onEnd;

  const update = (next: DuoMatch): void => {
    const prev = state.current!;
    state.current = next;
    if (next.m.up !== prev.m.up || next.m.matched !== prev.m.matched || next.turn !== prev.turn || next.m.done !== prev.m.done) {
      setVersion((v) => v + 1);
    }
    const w = duoMatchWinner(next);
    if (w !== null && !ended.current) {
      ended.current = true;
      end.current(w);
    }
  };

  useGameLoop((dt) => update(stepDuoMatch(state.current!, dt)), true);

  const turn = (i: number): void => {
    const { d, event } = duoFlip(state.current!, i);
    if (event === 'ignored') return;
    sfx.play('flip');
    update(d);
  };

  const d = state.current;
  const current = players[d.turn];
  return (
    <section class="stack duo-game">
      <div class="duo-turn" role="status" aria-live="polite">
        <PetStill pet={current} size="tiny" />
        <strong>{names[d.turn]}'s turn</strong>
      </div>
      <p class="duo-scores">
        <span>{names[0]}: {pairsText(d.pairs[0])}</span>
        <span>{names[1]}: {pairsText(d.pairs[1])}</span>
      </p>
      <div class={`match-grid${reducedMotion ? ' still' : ''}`} role="group" aria-label="Cards">
        {d.m.faces.map((face, i) => {
          const matched = d.m.matched[i]!;
          const shown = matched || d.m.up.includes(i);
          const label = shown ? `Card ${i + 1}, ${SNACK_FACES[face]}${matched ? ', matched' : ''}` : `Card ${i + 1}, face down`;
          return (
            <button
              key={i}
              type="button"
              class={`match-card notch${shown ? ' up' : ''}${matched ? ' matched' : ''}`}
              aria-label={label}
              aria-disabled={matched ? 'true' : undefined}
              onClick={() => turn(i)}
            >
              <GameFace key={shown ? 'up' : 'down'} class="card-art" sprite={shown ? faceSprite(face) : 'card'} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
