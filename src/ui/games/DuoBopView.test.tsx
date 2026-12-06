import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bopSchedule } from '../../core/games/bop';
import { GAME_TUNING } from '../../data';
import { DuoBopView } from './DuoBopView';
import { duoPets } from './duoTestPets';

const SEED = 99;
const mole = bopSchedule(SEED).find((p) => p.kind === 'mole')!;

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
  render(<DuoBopView players={duoPets()} names={names} seed={SEED} reducedMotion={false} onEnd={onEnd} />);
  return { onEnd };
}
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const half = (name: string): HTMLElement => screen.getByRole('group', { name: `${name}'s holes` });
const hole = (name: string, h: number): HTMLElement => within(half(name)).getAllByRole('button')[h]!;
const score = (name: string): string => within(half(name)).getByTestId('duo-bop-score').textContent ?? '';

describe('DuoBopView', () => {
  it("draws two halves with the far one (player 2's) turned upside down, each with its score at its edge", () => {
    setup();
    const top = half('Biscuit');
    const bottom = half('Mochi');
    expect(top.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top.classList.contains('flipped')).toBe(true);
    expect(bottom.classList.contains('flipped')).toBe(false);
    expect(within(top).getAllByRole('button')).toHaveLength(6);
    expect(within(bottom).getAllByRole('button')).toHaveLength(6);
    expect(score('Mochi')).toBe('Mochi: 0');
    expect(score('Biscuit')).toBe('Biscuit: 0');
  });

  it('shows the same pop-ups on both halves', () => {
    setup();
    advance(mole.at + 40);
    expect(hole('Mochi', mole.hole).getAttribute('aria-label')).toBe(`Hole ${mole.hole + 1}, mole`);
    expect(hole('Biscuit', mole.hole).getAttribute('aria-label')).toBe(`Hole ${mole.hole + 1}, mole`);
  });

  it('two pointerdowns in the same tick on opposite halves both score, and equal scores draw', () => {
    const { onEnd } = setup();
    advance(mole.at + 40);
    act(() => {
      fireEvent.pointerDown(hole('Biscuit', mole.hole), { button: 0 });
      fireEvent.pointerDown(hole('Mochi', mole.hole), { button: 0 });
    });
    expect(score('Mochi')).toBe('Mochi: 1');
    expect(score('Biscuit')).toBe('Biscuit: 1');
    expect(onEnd).not.toHaveBeenCalled();
    advance(GAME_TUNING.bop.durationMs);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith('draw');
  });

  it('plays a full game: the higher score wins when the timer ends', () => {
    const { onEnd } = setup();
    advance(mole.at + 40);
    act(() => void fireEvent.pointerDown(hole('Biscuit', mole.hole), { button: 0 }));
    expect(score('Biscuit')).toBe('Biscuit: 1');
    expect(score('Mochi')).toBe('Mochi: 0');
    advance(GAME_TUNING.bop.durationMs);
    expect(onEnd).toHaveBeenCalledWith(1);
  });

  it('shows the names it is given, so two Mochis carry their coops', () => {
    setup(['Mochi (Moon barn)', 'Mochi (Sunny barn)']);
    expect(score('Mochi (Moon barn)')).toBe('Mochi (Moon barn): 0');
    expect(score('Mochi (Sunny barn)')).toBe('Mochi (Sunny barn): 0');
  });
});
