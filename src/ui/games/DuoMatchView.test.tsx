import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newDuoMatch } from '../../core/games/duo';
import { MATCH_RULES } from '../../data';
import { DuoMatchView } from './DuoMatchView';
import { duoPets } from './duoTestPets';

const SEED = 7;
const faces = newDuoMatch(SEED).m.faces;
/** The board's pairs, as card index pairs. */
const pairs: [number, number][] = [];
faces.forEach((f, i) => {
  const j = faces.indexOf(f);
  if (j !== i) pairs.push([j, i]);
});
/** Two cards that don't match. */
const miss: [number, number] = [pairs[0]![0], pairs[1]![0]];

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(names: readonly [string, string] = ['Mochi', 'Biscuit']) {
  const onEnd = vi.fn();
  render(<DuoMatchView players={duoPets()} names={names} seed={SEED} reducedMotion={false} onEnd={onEnd} />);
  return { onEnd };
}
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const card = (i: number): HTMLElement => screen.getByRole('button', { name: new RegExp(`^Card ${i + 1},`) });
const flip = (i: number): void => void act(() => void fireEvent.click(card(i)));
const takePair = (p: [number, number]): void => {
  flip(p[0]);
  flip(p[1]);
};
const turnText = (): string => screen.getByRole('status').textContent ?? '';

describe('DuoMatchView', () => {
  it('has six pairs on the board', () => {
    expect(pairs.length).toBe(MATCH_RULES.pairs);
  });

  it('shows whose turn it is and both pair counts; a pair keeps the turn, a miss passes it', () => {
    setup();
    expect(turnText()).toBe("Mochi's turn");
    expect(screen.getByText('Mochi: 0 pairs')).toBeTruthy();
    expect(screen.getByText('Biscuit: 0 pairs')).toBeTruthy();
    takePair(pairs[2]!);
    expect(screen.getByText('Mochi: 1 pair')).toBeTruthy();
    expect(turnText()).toBe("Mochi's turn");
    flip(miss[0]);
    flip(miss[1]);
    advance(MATCH_RULES.missShowMs + 200);
    expect(turnText()).toBe("Biscuit's turn");
    expect(card(miss[0]).getAttribute('aria-label')).toMatch(/face down/);
  });

  it('plays a full game: most pairs wins', () => {
    const { onEnd } = setup();
    takePair(pairs[2]!); // Mochi 1
    flip(miss[0]);
    flip(miss[1]);
    advance(MATCH_RULES.missShowMs + 200);
    for (const p of pairs.filter((_, i) => i !== 2)) takePair(p); // Biscuit takes the other five
    expect(screen.getByText('Biscuit: 5 pairs')).toBeTruthy();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(1);
  });

  it('equal pairs is a draw; flipping straight after a miss hands the card to the next player', () => {
    const { onEnd } = setup();
    for (const p of pairs.slice(2, 5)) takePair(p); // Mochi 3
    flip(miss[0]);
    flip(miss[1]);
    flip(pairs[5]![0]); // no wait: this flip turns the miss down and is Biscuit's
    expect(turnText()).toBe("Biscuit's turn");
    flip(pairs[5]![1]);
    takePair(pairs[0]!);
    takePair(pairs[1]!); // Biscuit 3
    expect(onEnd).toHaveBeenCalledWith('draw');
  });

  it('shows the names it is given, so two Mochis carry their coops', () => {
    setup(['Mochi (Moon barn)', 'Mochi (Sunny barn)']);
    expect(turnText()).toBe("Mochi (Moon barn)'s turn");
    expect(screen.getByText('Mochi (Moon barn): 0 pairs')).toBeTruthy();
    expect(screen.getByText('Mochi (Sunny barn): 0 pairs')).toBeTruthy();
  });
});
