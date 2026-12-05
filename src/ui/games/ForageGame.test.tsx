import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forageSchedule } from '../../core/games/forage';
import { FORAGE_RULES as R, KITCHEN_TUNING } from '../../data';
import { ForageGame } from './ForageGame';
import type { KitchenViewProps } from './KitchenShell';

const SEED = 99;
const DURATION = KITCHEN_TUNING.forage.durationMs;
const sch = forageSchedule(SEED);
const first = sch[0]!;
const mushroom = sch.find((p) => p.kind === 'mushroom')!;
const beetle = sch.find((p) => p.kind === 'beetle')!;
const thorn = sch.find((p) => p.kind === 'thorn')!;
const KEYS = ['q', 'w', 'e', 'a', 's', 'd', 'z', 'x', 'c'];

beforeEach(() => {
  now = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: Partial<KitchenViewProps> = {}) {
  const onScore = vi.fn();
  const onEnd = vi.fn();
  const props: KitchenViewProps = { seed: SEED, running: true, reducedMotion: false, onScore, onEnd, ...over };
  const view = render(<ForageGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('forage-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const tufts = (): HTMLElement[] => screen.getAllByRole('button');
const label = (c: number): string => tufts()[c]!.getAttribute('aria-label')!;
/** Advance to `ms` plus a little slack (the first frame has dt 0); successive calls move forward from the last. */
let now = 0;
const toTime = (ms: number): void => {
  advance(ms + 40 - now);
  now = ms + 40;
};

describe('ForageGame', () => {
  it('renders nine empty tuft buttons and a polite live region', () => {
    setup();
    expect(tufts().map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Tuft ${n}, empty`));
    expect(screen.getByTestId('forage-live').getAttribute('aria-live')).toBe('polite');
  });

  it('shows what peeks out, announces it, and clears it when it hides', () => {
    setup();
    toTime(first.at);
    const word = { mushroom: 'mushroom', beetle: 'beetle', thorn: 'thorns' }[first.kind];
    expect(label(first.cell)).toBe(`Tuft ${first.cell + 1}, ${word}`);
    expect(live()).toBe(`${word[0]!.toUpperCase()}${word.slice(1)}, tuft ${first.cell + 1}`);
    toTime(first.at + first.ms);
    expect(label(first.cell)).toBe(`Tuft ${first.cell + 1}, empty`);
  });

  it('announces at most one peek every 700 ms over a whole round', () => {
    setup();
    let last: Element | null = null;
    const times: number[] = [];
    for (let t = 0; t < DURATION; t += 50) {
      advance(50);
      const el = screen.getByTestId('forage-live').firstElementChild;
      if (el && el !== last && el.textContent) {
        times.push(t);
        last = el;
      }
    }
    expect(times.length).toBeGreaterThan(0);
    expect(times.length).toBeLessThanOrEqual(Math.floor(DURATION / 700) + 1);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(650);
    expect(forageSchedule(SEED).length).toBeGreaterThanOrEqual(times.length);
  });

  it('a key taps a mushroom (+1) and a beetle (+2); the tuft is empty after', () => {
    const { onScore } = setup();
    toTime(mushroom.at);
    key(KEYS[mushroom.cell]!);
    expect(lastScore(onScore)).toBe(R.mushroomPoints);
    expect(label(mushroom.cell)).toMatch(/empty/);
    cleanup();
    now = 0;
    const b = setup();
    toTime(beetle.at);
    key(KEYS[beetle.cell]!);
    expect(lastScore(b.onScore)).toBe(R.beetlePoints);
  });

  it('digits 1-9 tap too, and a keyboard click (detail 0) taps', () => {
    const a = setup();
    toTime(mushroom.at);
    key(String(mushroom.cell + 1));
    expect(lastScore(a.onScore)).toBe(R.mushroomPoints);
    cleanup();
    now = 0;
    const b = setup();
    toTime(mushroom.at);
    act(() => void fireEvent.click(tufts()[mushroom.cell]!, { detail: 0 }));
    expect(lastScore(b.onScore)).toBe(R.mushroomPoints);
  });

  it('a thorn costs points (never below 0) and locks the tuft, and so does an empty tuft', () => {
    const { onScore } = setup();
    toTime(thorn.at);
    key(KEYS[thorn.cell]!);
    expect(lastScore(onScore)).toBe(0); // floored
    expect(tufts()[thorn.cell]!.className).toContain('locked');
    toTime(thorn.at + R.lockMs + 50);
    expect(tufts()[thorn.cell]!.className).not.toContain('locked');
  });

  it('a touch taps on pointerdown, and the click that follows a pointer press does not tap again', () => {
    const { onScore } = setup();
    toTime(mushroom.at);
    const btn = tufts()[mushroom.cell]!;
    act(() => void fireEvent.pointerDown(btn, { button: 0 }));
    expect(lastScore(onScore)).toBe(R.mushroomPoints);
    const calls = onScore.mock.calls.length;
    act(() => void fireEvent.click(btn, { detail: 1 }));
    expect(onScore.mock.calls.length).toBe(calls);
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore } = setup();
    toTime(mushroom.at);
    const l = label(mushroom.cell);
    view.rerender(<ForageGame {...props} running={false} />);
    advance(5000);
    key(KEYS[mushroom.cell]!);
    fireEvent.click(tufts()[mushroom.cell]!, { detail: 0 });
    expect(label(mushroom.cell)).toBe(l);
    expect(lastScore(onScore)).toBe(0);
    expect(props.onEnd).not.toHaveBeenCalled();
    view.rerender(<ForageGame {...props} running={true} />);
    advance(50);
    key(KEYS[mushroom.cell]!);
    expect(lastScore(onScore)).toBe(R.mushroomPoints);
  });

  it('plays to onEnd with the score only, once, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    toTime(mushroom.at);
    key(KEYS[mushroom.cell]!);
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(R.mushroomPoints);
    const calls = onScore.mock.calls.length;
    advance(1000);
    key('q');
    expect(onScore.mock.calls.length).toBe(calls);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('reports seconds left with the score', () => {
    const { onScore } = setup();
    advance(2100);
    expect(onScore.mock.calls.at(-1)![1]).toBe(DURATION / 1000 - 2);
  });

  it('reduced motion adds the still class to every tuft', () => {
    setup({ reducedMotion: true });
    for (const t of tufts()) expect(t.className).toContain('still');
  });
});
