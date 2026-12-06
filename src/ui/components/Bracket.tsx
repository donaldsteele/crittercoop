import { useMemo } from 'preact/hooks';
import { decodeGameNightCode } from '../../core/sharecode';
import type { Tournament } from '../../core/tournament';
import type { Pet } from '../../core/types';
import { PetStill } from './PetStill';

/** "Final", "Semi-finals", "Quarter-finals", counted back from the last round. */
export function roundName(round: number, rounds: number): string {
  const fromEnd = rounds - 1 - round;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semi-finals';
  return 'Quarter-finals';
}

/** Each entrant's pet, read back from its entry code (null if it cannot be read). */
export function entrantPets(t: Tournament): (Pet | null)[] {
  return t.entrants.map((e) => {
    const d = decodeGameNightCode(e.code);
    return d.ok && d.kind === 'entry' ? d.payload.pet : null;
  });
}

/** The bracket, round by round: names and pets, winners marked, byes and matches still to come. */
export function Bracket({ t }: { t: Tournament }) {
  const pets = useMemo(() => entrantPets(t), [t.entrants]);
  const current = t.current ?? null;
  return (
    <section class="panel notch stack bracket" aria-label="Bracket">
      {t.rounds.map((slots, r) => (
        <div key={r} class="bracket-round">
          <h3>{roundName(r, t.rounds.length)}</h3>
          <ul class="bracket-matches">
            {Array.from({ length: slots.length / 2 }, (_, m) => {
              const sides = [slots[2 * m] ?? null, slots[2 * m + 1] ?? null];
              const winner = t.winners[r]?.[m] ?? null;
              const bye = r === 0 && sides.includes(null);
              const playing = current?.round === r && current.match === m;
              return (
                <li key={m} class={`bracket-match notch${playing ? ' playing' : ''}`}>
                  {sides.map((i, k) => {
                    if (i === null) return <span key={k} class="bracket-slot empty">{bye ? 'Bye' : 'Winner to come'}</span>;
                    const e = t.entrants[i]!;
                    const won = winner === i;
                    const pet = pets[i];
                    return (
                      <span key={k} class={`bracket-slot${won ? ' won' : winner !== null ? ' lost' : ''}`}>
                        {pet && <PetStill pet={pet} size="tiny" />}
                        <span>
                          {won ? <strong>{e.name}</strong> : e.name}
                          <span class="bracket-coop"> · {e.coopName}</span>
                          {won && !bye && <span class="visually-hidden"> (won)</span>}
                        </span>
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
