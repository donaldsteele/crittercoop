import type { ComponentChildren } from 'preact';
import type { SparResult } from '../../core/spar';
import { FOODS } from '../../data';
import { drawPetStill, sizeScale } from '../../render/petRenderer';
import { drawSparIcon } from '../../render/sparArt';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';
import { displayEntry } from './SparFight';

export interface SparOutcome { won: boolean; repeat: boolean; rewardFood?: number; ribbon: boolean }

interface Props {
  result: SparResult;
  mySide: 'a' | 'b';
  outcome: SparOutcome;
  onRematch: () => void;
  onDone: () => void;
  /** Extra content under the rewards, such as your code for the friend. */
  children?: ComponentChildren;
}

const SCALE = 3;

/** Who won, each round's points (yours first) and what it earned. */
export function SparResultCard({ result, mySide, outcome, onRematch, onDone, children }: Props) {
  const theirSide: 'a' | 'b' = mySide === 'a' ? 'b' : 'a';
  const winner = result[result.winner].pet;
  const entry = displayEntry(winner);
  const k = (s: 'a' | 'b'): 0 | 1 => (s === 'a' ? 0 : 1);
  const food = outcome.rewardFood === undefined ? undefined : FOODS.find((f) => f.id === outcome.rewardFood)?.name;
  const size = 16 * sizeScale(winner.genes.size, SCALE);
  return (
    <section class="spar-result stack">
      {outcome.repeat && <p class="banner notch">You've already had this fight. Here's the replay.</p>}
      <div class="panel notch spar-winner">
        <PixelCanvas
          width={64}
          height={64}
          label={`${winner.name} with a ribbon`}
          draw={(ctx) => {
            drawPetStill(ctx, entry, Math.round((64 - size) / 2), 64 - size, SCALE);
            // The ribbon sits just above the winner's head, whatever its size.
            drawSparIcon(ctx, 'ribbon', Math.min(48, Math.round(32 + size / 2 - 4)), Math.max(0, 64 - size - 18), 2);
          }}
        />
        <h2>{winner.name} wins!</h2>
        {result.finale && <p class="sub">Won in the Showoff finale</p>}
        <ul class="spar-rounds" data-testid="spar-rounds">
          {result.rounds.map((r, i) => (
            <li key={i}>
              <span class="spar-round-no">Round {i + 1}</span>
              {[mySide, theirSide].map((s) => (
                <span key={s} class={r.points[k(s)] > 0 ? 'scored' : undefined} data-name={result[s].pet.name} data-points={r.points[k(s)]}>
                  {result[s].pet.name} {r.points[k(s)]}
                </span>
              ))}
            </li>
          ))}
        </ul>
        {!outcome.repeat && (
          <div class="spar-rewards">
            {food ? <p class="reward notch">+1 {food}</p> : <p class="hint">No rewards left today</p>}
            {outcome.ribbon && <p class="reward notch">+1 ribbon</p>}
          </div>
        )}
      </div>
      {children}
      <div class="actions two">
        <PixelButton onClick={onRematch}>Rematch</PixelButton>
        <PixelButton variant="plain" onClick={onDone}>
          Done
        </PixelButton>
      </div>
    </section>
  );
}
