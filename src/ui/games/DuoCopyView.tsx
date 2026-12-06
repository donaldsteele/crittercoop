import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { PAD_NAMES } from '../../core/games/copy';
import { duoPad, litDuoPad, newDuoCopy, stepDuoCopy } from '../../core/games/duo';
import type { DuoCopy } from '../../core/games/duo';
import { PetStill } from '../components/PetStill';
import { PAD_COLOURS } from './CopyGame';
import type { DuoViewProps } from './DuoMatchView';
import { padOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

/** What the players are told: "Watch" while the pattern plays, then whose turn it is to repeat it or add one. */
export function copyPrompt(d: DuoCopy, name: string): string {
  if (d.phase === 'show') return 'Watch';
  if (d.phase === 'repeat') return `${name}, repeat it`;
  return `${name}, add one`;
}

/**
 * Two-player Copy Me: the players share one pattern. Each turn the game plays it, the player repeats it, then adds a
 * pad. The first to miss loses. The pads and their colours are the single-player game's; there is no timer.
 */
export function DuoCopyView({ players, names, onEnd }: DuoViewProps) {
  const state = useRef<DuoCopy>(newDuoCopy());
  const ended = useRef(false);
  const [, setVersion] = useState(0);
  const end = useRef(onEnd);
  end.current = onEnd;

  const set = (next: DuoCopy): void => {
    const prev = state.current;
    state.current = next;
    if (next.phase !== prev.phase || next.pos !== prev.pos || litDuoPad(next) !== litDuoPad(prev)) setVersion((v) => v + 1);
  };

  useGameLoop((dt) => set(stepDuoCopy(state.current, dt)), true);

  const press = (pad: number): void => {
    if (ended.current) return;
    const { d, event } = duoPad(state.current, pad);
    if (event === 'ignored') return;
    sfx.play(event === 'wrong' ? 'bump' : 'catch');
    set(d);
    if (d.loser !== null) {
      ended.current = true;
      end.current(d.loser === 0 ? 1 : 0);
    }
  };

  useGameKeys(true, {
    down: (key, repeat) => {
      const p = padOfKey(key);
      if (p !== null && !repeat) press(p);
    },
  });

  const d = state.current;
  const lit = litDuoPad(d);
  const player = players[d.turn];
  return (
    <section class="stack duo-game">
      <div class="duo-turn">
        <PetStill pet={player} size="tiny" />
        <strong role="status" aria-live="polite">{copyPrompt(d, names[d.turn])}</strong>
      </div>
      <p class="duo-scores">
        <span>Pattern: {d.seq.length}</span>
      </p>
      <div class="copy-grid" role="group" aria-label="Pads">
        {PAD_NAMES.map((name, i) => (
          <button
            key={name}
            type="button"
            class={`copy-pad notch${lit === i ? ' lit' : ''}`}
            style={{ '--pad': PAD_COLOURS[i] }}
            onClick={() => press(i)}
            onMouseDown={(e) => e.preventDefault()}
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
    </section>
  );
}
