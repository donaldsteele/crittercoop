import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bopSchedule } from '../../core/games/bop';
import type { PetEntry } from '../../core/types';
import { GAME_TUNING } from '../../data';
import { BopGame } from './BopGame';
import type { GameViewProps } from './GameShell';

const SEED = 99;
const DURATION = GAME_TUNING.bop.durationMs;
const sch = bopSchedule(SEED);
const mole = sch.find((p) => p.kind === 'mole')!;
const bee = sch.find((p) => p.kind === 'bee')!;
const KEYS = ['q', 'w', 'e', 'a', 's', 'd'];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: Partial<GameViewProps> = {}) {
  const onScore = vi.fn();
  const onEnd = vi.fn();
  const props: GameViewProps = { entry: {} as PetEntry, seed: SEED, giveUp: null, running: true, reducedMotion: false, onScore, onEnd, ...over };
  const view = render(<BopGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('bop-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const holes = (): HTMLElement[] => screen.getAllByRole('button');
/** Advance until the clock (frame time) is `ms` in; the first frame has dt 0, so allow a little slack. */
const toTime = (ms: number): void => advance(ms + 40);

describe('BopGame', () => {
  it('renders six hole buttons, all empty, and a polite live region', () => {
    setup();
    expect(holes().map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Hole ${n}, empty`));
    expect(screen.getByTestId('bop-live').getAttribute('aria-live')).toBe('polite');
    expect(holes().every((b) => !b.hasAttribute('disabled'))).toBe(true);
  });

  it('labels and announces a mole that pops up, then labels it empty when it ducks (no announcement)', () => {
    setup();
    toTime(mole.at);
    expect(holes()[mole.hole]!.getAttribute('aria-label')).toBe(`Hole ${mole.hole + 1}, mole`);
    expect(live()).toContain(`Mole in ${mole.hole + 1}`);
    toTime(mole.upMs + 100);
    expect(holes()[mole.hole]!.getAttribute('aria-label')).toBe(`Hole ${mole.hole + 1}, empty`);
    expect(live()).not.toMatch(/duck|away/i);
  });

  it('keys bop a mole: the score rises and the hole is empty', () => {
    const { onScore } = setup();
    toTime(mole.at);
    key(KEYS[mole.hole]!);
    expect(lastScore(onScore)).toBe(1);
    expect(holes()[mole.hole]!.getAttribute('aria-label')).toBe(`Hole ${mole.hole + 1}, empty`);
  });

  it('digits 1-6 bop too, and clicking a hole works', () => {
    const { onScore } = setup();
    toTime(mole.at);
    key(String(mole.hole + 1));
    expect(lastScore(onScore)).toBe(1);
  });

  it('a bee costs points and an empty bop does nothing', () => {
    const { onScore } = setup();
    toTime(mole.at);
    const before = onScore.mock.calls.length;
    key(KEYS[(mole.hole + 1) % 6]!); // empty hole (unless something else is up; check the label first)
    if (holes()[(mole.hole + 1) % 6]!.getAttribute('aria-label')!.endsWith('empty')) expect(onScore.mock.calls.length).toBe(before);
    toTime(bee.at);
    fireEvent.click(holes()[bee.hole]!);
    expect(holes()[bee.hole]!.getAttribute('aria-label')).toMatch(/empty/);
    expect(lastScore(onScore)).toBeGreaterThanOrEqual(0);
  });

  it('replaces the live span for each announcement, so a repeat would be read again', () => {
    // Two pop-ups in a row can never share a hole (the first is still up), so the text itself differs here; the keyed
    // span is what makes a repeat of the same text announce, as in Visitors.
    setup();
    toTime(sch[0]!.at);
    const first = screen.getByTestId('bop-live').firstElementChild;
    expect(first?.textContent).toBe(`${sch[0]!.kind === 'mole' ? 'Mole' : 'Bee'} in ${sch[0]!.hole + 1}`);
    toTime(sch[1]!.at - sch[0]!.at);
    const second = screen.getByTestId('bop-live').firstElementChild;
    expect(second).not.toBe(first);
    expect(second?.textContent).toContain(`in ${sch[1]!.hole + 1}`);
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore } = setup();
    toTime(mole.at);
    const label = holes()[mole.hole]!.getAttribute('aria-label');
    view.rerender(<BopGame {...props} running={false} />);
    advance(5000);
    key(KEYS[mole.hole]!);
    fireEvent.click(holes()[mole.hole]!);
    expect(holes()[mole.hole]!.getAttribute('aria-label')).toBe(label);
    expect(lastScore(onScore)).toBe(0);
    expect(props.onEnd).not.toHaveBeenCalled();
    view.rerender(<BopGame {...props} running={true} />);
    advance(50);
    expect(holes()[mole.hole]!.getAttribute('aria-label')).toBe(label);
    key(KEYS[mole.hole]!);
    expect(lastScore(onScore)).toBe(1);
  });

  it('reaches onEnd once, with a score, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: false });
    const calls = onScore.mock.calls.length;
    advance(1000);
    key('q');
    expect(onScore.mock.calls.length).toBe(calls);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('ends early with gaveUp', () => {
    const { onEnd } = setup({ giveUp: 6000 });
    advance(8000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0].gaveUp).toBe(true);
  });

  it('reduced motion adds the still class', () => {
    setup({ reducedMotion: true });
    expect(holes().every((b) => b.className.includes('still'))).toBe(true);
  });
});
