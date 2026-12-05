import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { berryPatchSchedule } from '../../core/games/berryPatch';
import { BERRY_RULES as R, KITCHEN_TUNING } from '../../data';
import { BerryPatchGame } from './BerryPatchGame';
import type { KitchenViewProps } from './KitchenShell';

const SEED = 99;
const DURATION = KITCHEN_TUNING['berry-patch'].durationMs;
const sch = berryPatchSchedule(SEED);
const first = sch[0]!;
const RIPE_AT = first.at + R.growMs;
const KEYS = ['q', 'w', 'e', 'a', 's', 'd'];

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
  const view = render(<BerryPatchGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('berry-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const bushes = (): HTMLElement[] => screen.getAllByRole('button');
const label = (b: number): string => bushes()[b]!.getAttribute('aria-label')!;
/** Advance to `ms` plus a little slack (the first frame has dt 0); successive calls move forward from the last. */
let now = 0;
const toTime = (ms: number): void => {
  advance(ms + 40 - now);
  now = ms + 40;
};

describe('BerryPatchGame', () => {
  it('renders six empty bush buttons and a polite live region', () => {
    setup();
    expect(bushes().map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Bush ${n}, empty`));
    expect(screen.getByTestId('berry-live').getAttribute('aria-live')).toBe('polite');
  });

  it('shows an unripe berry, then a ripe one with an announcement, then empty again', () => {
    setup();
    toTime(first.at);
    expect(label(first.bush)).toBe(`Bush ${first.bush + 1}, unripe berry`);
    expect(live()).toBe('');
    toTime(RIPE_AT);
    expect(label(first.bush)).toBe(`Bush ${first.bush + 1}, ripe berry`);
    expect(live()).toBe(`Ripe berry, bush ${first.bush + 1}`);
    toTime(RIPE_AT + first.ripeMs);
    expect(label(first.bush)).toBe(`Bush ${first.bush + 1}, empty`);
  });

  it('a key picks a ripe berry: the score rises and the bush is empty', () => {
    const { onScore } = setup();
    toTime(RIPE_AT);
    key(KEYS[first.bush]!);
    expect(lastScore(onScore)).toBe(1);
    expect(label(first.bush)).toMatch(/empty/);
  });

  it('digits 1-6 pick too, and a keyboard click (detail 0) picks', () => {
    const a = setup();
    toTime(RIPE_AT);
    key(String(first.bush + 1));
    expect(lastScore(a.onScore)).toBe(1);
    cleanup();
    now = 0;
    const b = setup();
    toTime(RIPE_AT);
    act(() => void fireEvent.click(bushes()[first.bush]!, { detail: 0 }));
    expect(lastScore(b.onScore)).toBe(1);
  });

  it('an unripe or empty tap costs a point (never below 0) and locks that bush', () => {
    const { onScore } = setup();
    toTime(first.at + 100); // unripe
    const b = first.bush;
    key(KEYS[b]!);
    expect(lastScore(onScore)).toBe(0); // floored
    expect(bushes()[b]!.className).toContain('locked');
    toTime(RIPE_AT);
    key(KEYS[b]!); // still locked: nothing happens even though it is ripe
    expect(lastScore(onScore)).toBe(0);
    expect(label(b)).toMatch(/ripe berry/);
    toTime(first.at + 100 + R.lockMs + 50);
    expect(bushes()[b]!.className).not.toContain('locked');
    key(KEYS[b]!);
    expect(lastScore(onScore)).toBe(1);
    const other = (b + 2) % 6;
    key(KEYS[other]!);
    expect(lastScore(onScore)).toBe(0);
  });

  it('a touch picks on pointerdown, and the click that follows a pointer press does not tap again', () => {
    const { onScore } = setup();
    toTime(RIPE_AT);
    const btn = bushes()[first.bush]!;
    act(() => void fireEvent.pointerDown(btn, { button: 0 }));
    expect(lastScore(onScore)).toBe(1);
    const calls = onScore.mock.calls.length;
    act(() => void fireEvent.click(btn, { detail: 1 }));
    expect(onScore.mock.calls.length).toBe(calls);
    expect(lastScore(onScore)).toBe(1);
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore } = setup();
    toTime(RIPE_AT);
    const l = label(first.bush);
    view.rerender(<BerryPatchGame {...props} running={false} />);
    advance(5000);
    key(KEYS[first.bush]!);
    fireEvent.click(bushes()[first.bush]!, { detail: 0 });
    expect(label(first.bush)).toBe(l);
    expect(lastScore(onScore)).toBe(0);
    expect(props.onEnd).not.toHaveBeenCalled();
    view.rerender(<BerryPatchGame {...props} running={true} />);
    advance(50);
    key(KEYS[first.bush]!);
    expect(lastScore(onScore)).toBe(1);
  });

  it('plays to onEnd with the score only, once, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    toTime(RIPE_AT);
    key(KEYS[first.bush]!);
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(1);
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

  it('reduced motion adds the still class', () => {
    setup({ reducedMotion: true });
    expect(bushes().every((b) => b.className.includes('still'))).toBe(true);
  });
});
