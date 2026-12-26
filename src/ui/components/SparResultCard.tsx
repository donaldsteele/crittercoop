import type { ComponentChildren } from 'preact';
import type { SparResult } from '../../core/spar';
import type { Pet } from '../../core/types';
import { FOODS, LEAGUE_TIER_NAMES } from '../../data';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { drawSparIcon } from '../../render/sparArt';
import { PET_CANVASES, petBase } from '../layout';
import { PixelButton } from './PixelButton';
import { StillCanvas } from './StillCanvas';
import { displayEntry } from './SparFight';

export interface LeagueOutcome { firstWin: boolean; tierUp: number | null; champion: boolean; /** The league opponent's name. */ against?: string }
export interface SparOutcome { won: boolean; repeat: boolean; rewardFood?: number; ribbon: boolean; league?: LeagueOutcome }

interface Props {
  result: SparResult;
  mySide: 'a' | 'b';
  outcome: SparOutcome;
  onRematch: () => void;
  onDone: () => void;
  /** Extra content under the rewards, such as your code for the friend. */
  children?: ComponentChildren;
}

const { w: W, ground: GROUND, base: BASE } = PET_CANVASES.sparResult;

const winnerName = (r: SparResult, side: 'a' | 'b'): string => r[side].pet.name;

/**
 * The winner with its ribbon, in the result's W × H box: a chonky adult fills it, so its canvas is a StillCanvas with
 * room for the art's reach at the most canvas px per art px the box draws at (a chonky pet's, base + 1).
 */
export function WinnerStill({ pet }: { pet: Pet }) {
  const entry = displayEntry(pet);
  return (
    <StillCanvas
      box={W}
      px={BASE + 1}
      css={2}
      label={`${pet.name} with a ribbon`}
      class="spar-winner-sprite"
      draw={(ctx, x0, y0) => {
        const base = petBase(pet, 'sparResult');
        const size = spriteSize(pet, base);
        drawPetStill(ctx, entry, x0 + Math.round((W - size) / 2), y0 + GROUND - size, base);
        // The ribbon sits just above the winner's head, whatever its size, never above the box.
        drawSparIcon(ctx, 'ribbon', x0 + Math.min(W - 16, Math.round(W / 2 + size / 2 - 4)), y0 + Math.max(0, GROUND - size - 18), 2);
      }}
    />
  );
}

/** Who won, each round's points (yours first) and what it earned. */
export function SparResultCard({ result, mySide, outcome, onRematch, onDone, children }: Props) {
  const theirSide: 'a' | 'b' = mySide === 'a' ? 'b' : 'a';
  const winner = result[result.winner].pet;
  const k = (s: 'a' | 'b'): 0 | 1 => (s === 'a' ? 0 : 1);
  const food = outcome.rewardFood === undefined ? undefined : FOODS.find((f) => f.id === outcome.rewardFood)?.name;
  return (
    <section class="spar-result stack">
      {outcome.repeat && <p class="banner notch">You've already had this fight. Here's the replay.</p>}
      <div class="panel notch spar-winner">
        <WinnerStill pet={winner} />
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
            {outcome.ribbon && (
              <p class="reward notch">{outcome.league?.firstWin && outcome.league.against ? `First win against ${outcome.league.against}: +1 ribbon` : '+1 ribbon'}</p>
            )}
            {outcome.league?.tierUp != null && (
              <p class="reward notch">{`Tier ${outcome.league.tierUp} ${LEAGUE_TIER_NAMES[outcome.league.tierUp - 1] ?? ''} unlocked!`}</p>
            )}
            {outcome.league?.champion && <p class="reward notch">{winnerName(result, mySide)} is a League Champion!</p>}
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
