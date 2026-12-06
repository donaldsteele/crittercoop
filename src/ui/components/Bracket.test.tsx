import { cleanup, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addEntrant, newTournament, startBracket } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import { friendEntry } from '../screens/gameNightTestKit';
import { Bracket, roundName } from './Bracket';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function bracketOf(n: number): Tournament {
  let t = newTournament(5, 0);
  for (let i = 0; i < n; i++) {
    const r = addEntrant(t, friendEntry(60 + i, `Barn ${i}`).code, false);
    if (!r.ok) throw new Error(String(r.reason));
    t = r.t;
  }
  return startBracket(t, 1);
}

describe('Bracket', () => {
  it('names the rounds from the final back', () => {
    expect(roundName(2, 3)).toBe('Final');
    expect(roundName(1, 3)).toBe('Semi-finals');
    expect(roundName(0, 3)).toBe('Quarter-finals');
  });

  it('shows every entrant, byes going straight through, and later matches to come', () => {
    const t = bracketOf(3);
    render(<Bracket t={t} />);
    const box = screen.getByRole('region', { name: 'Bracket' });
    expect(within(box).getByRole('heading', { name: 'Semi-finals' })).toBeTruthy();
    expect(within(box).getByRole('heading', { name: 'Final' })).toBeTruthy();
    for (const e of t.entrants) expect(within(box).getAllByText(e.name).length).toBeGreaterThan(0);
    expect(within(box).getByText('Bye')).toBeTruthy();
    expect(within(box).getByText('Winner to come')).toBeTruthy();
    // The pet with the bye is already in the final.
    const byeWinner = t.entrants[t.winners[0]!.find((w) => w !== null)!]!.name;
    expect(within(box).getAllByText(byeWinner)).toHaveLength(2);
  });
});
