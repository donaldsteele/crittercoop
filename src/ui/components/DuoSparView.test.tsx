import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { duoWinner, pickDuo } from '../../core/duoSpar';
import type { DuoSpar } from '../../core/duoSpar';
import type { Move } from '../../core/sharecode';
import { addEntrant, champion, duoFor, newTournament, nextMatch, savePick, startBracket } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import { friendEntry } from '../screens/gameNightTestKit';
import { DuoSparView, roundView } from './DuoSparView';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function bracket(): Tournament {
  let t = newTournament(9, 0);
  for (const seed of [21, 22]) {
    const r = addEntrant(t, friendEntry(seed, `Barn ${seed}`).code, false);
    if (!r.ok) throw new Error(String(r.reason));
    t = r.t;
  }
  return startBracket(t, 3);
}

function Harness({ start, saves }: { start: Tournament; saves: Tournament[] }) {
  const [t, setT] = useState(start);
  if (!nextMatch(t)) return <p>Bracket done</p>;
  return (
    <DuoSparView
      t={t}
      onSave={(next) => {
        saves.push(next);
        setT(next);
      }}
    />
  );
}

const pick = (move: string): void => {
  fireEvent.click(within(screen.getByRole('group', { name: 'Your move' })).getByRole('button', { name: new RegExp(move) }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
};

describe('DuoSparView', () => {
  it('plays a match: prompt, cover, second prompt, fight, and the winner after round 3', () => {
    const t = bracket();
    const [a, b] = [t.entrants[t.rounds[0]![0]!]!.name, t.entrants[t.rounds[0]![1]!]!.name];
    const saves: Tournament[] = [];
    render(<Harness start={t} saves={saves} />);

    expect(screen.getByText(`${a}'s player, pick a move. ${b}'s player, look away.`)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Done' }).disabled).toBe(true);
    pick('Pounce');
    // Saved before the cover shows; the cover hides the moves.
    expect(saves.at(-1)!.current!.picks).toEqual([['pounce'], []]);
    expect(screen.getByRole('heading', { name: `Pass the phone to ${b}'s player` })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Your move' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `I'm ${b}'s player` }));
    expect(screen.getByText(`${b}'s player, pick a move. ${a}'s player, look away.`)).toBeTruthy();
    for (const btn of within(screen.getByRole('group', { name: 'Your move' })).getAllByRole('button')) {
      expect(btn.getAttribute('aria-pressed')).toBe('false');
    }
    pick('Guard');
    expect(screen.getByTestId('narration')).toBeTruthy();
    expect(screen.getByText('Round 1 of 3')).toBeTruthy(); // the fight, at round 1

    // Round 2: b picks first.
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText(`${b}'s player, pick a move. ${a}'s player, look away.`)).toBeTruthy();
    pick('Trick');
    fireEvent.click(screen.getByRole('button', { name: `I'm ${a}'s player` }));
    pick('Trick');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    // Round 3: a picks first again.
    expect(screen.getByText(`${a}'s player, pick a move. ${b}'s player, look away.`)).toBeTruthy();
    pick('Guard');
    fireEvent.click(screen.getByRole('button', { name: `I'm ${b}'s player` }));
    pick('Pounce');
    expect(saves.at(-1)!.current!.picks).toEqual([['pounce', 'trick', 'guard'], ['guard', 'trick', 'pounce']]);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    const last = saves.at(-1)!;
    const w = duoWinner(duoFor(last, 0, 0));
    expect(screen.getByRole('heading', { name: `${[a, b][w]} wins!` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See the champion' }));
    expect(champion(saves.at(-1)!)).toBe(last.rounds[0]![w]);
    expect(saves.at(-1)!.current).toBeNull();
  });
});

describe('DuoSparView resume', () => {
  it('replays the last completed round before the next pick', () => {
    let t = bracket();
    t = savePick(savePick(t, 0, 'pounce'), 1, 'guard'); // round 1 complete, its reveal maybe unseen
    const [a, b] = [t.entrants[t.rounds[0]![0]!]!.name, t.entrants[t.rounds[0]![1]!]!.name];
    render(<Harness start={t} saves={[]} />);
    expect(screen.getByText('Round 1 of 3')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Your move' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText(`${b}'s player, pick a move. ${a}'s player, look away.`)).toBeTruthy();
  });

  it('goes straight to the pending pick mid-round', () => {
    const t = savePick(bracket(), 0, 'pounce');
    const [a, b] = [t.entrants[t.rounds[0]![0]!]!.name, t.entrants[t.rounds[0]![1]!]!.name];
    render(<Harness start={t} saves={[]} />);
    expect(screen.getByText(`${b}'s player, pick a move. ${a}'s player, look away.`)).toBeTruthy();
  });
});

describe('roundView', () => {
  function duo(): DuoSpar {
    const t = bracket();
    let d = duoFor(t, 0, 0);
    const moves: [Move, Move][] = [['pounce', 'guard'], ['trick', 'trick'], ['guard', 'pounce']];
    moves.forEach(([x, y], i) => {
      const first = i === 1 ? 1 : 0;
      d = first === 0 ? pickDuo(pickDuo(d, 0, x), 1, y) : pickDuo(pickDuo(d, 1, y), 0, x);
    });
    return d;
  }

  it('shows rounds up to k, starting at round k', () => {
    const d = duo();
    const r1 = roundView(d, 1);
    expect(r1.result.log.every((b) => b.round === 1)).toBe(true);
    expect(r1.from).toBe(0);
    const r2 = roundView(d, 2);
    expect(r2.result.log.every((b) => b.round === 1 || b.round === 2)).toBe(true);
    expect(r2.result.log[r2.from]!.round).toBe(2);
    expect(r2.result.log[r2.from - 1]!.round).toBe(1);
  });

  it('plays the finale and result after round 3', () => {
    const r3 = roundView(duo(), 3);
    expect(r3.result.log[r3.from]!.round).toBe(3);
    expect(r3.result.log.at(-1)!.kind).toBe('result');
  });

  it('puts the first side on the left', () => {
    const d = duo();
    const v = roundView(d, 1);
    expect(v.result[v.mySide].pet.name).toBe(d.x.pet.name);
  });
});
