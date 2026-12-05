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
    expect(live()).toBe(`Mole ${mole.hole + 1}`);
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

  it('an empty bop costs a point (never below 0) and locks that hole for a moment', () => {
    const { onScore } = setup();
    toTime(mole.at);
    const empty = (mole.hole + 3) % 6; // only the first mole is up this early
    expect(holes()[empty]!.getAttribute('aria-label')).toBe(`Hole ${empty + 1}, empty`);
    key(KEYS[empty]!);
    expect(lastScore(onScore)).toBe(0); // floored
    key(KEYS[mole.hole]!);
    expect(lastScore(onScore)).toBe(1);
    key(KEYS[empty]!);
    expect(lastScore(onScore)).toBe(1); // still locked: nothing happens
    const other = (mole.hole + 4) % 6;
    key(KEYS[other]!);
    expect(lastScore(onScore)).toBe(0); // an empty bop costs 1
  });

  it('a touch bops on pointerdown, and the click that follows a pointer press does not bop again', () => {
    const { onScore } = setup();
    toTime(mole.at);
    const btn = holes()[mole.hole]!;
    act(() => void fireEvent.pointerDown(btn, { button: 0 }));
    expect(lastScore(onScore)).toBe(1);
    expect(btn.getAttribute('aria-label')).toMatch(/empty/);
    const calls = onScore.mock.calls.length;
    act(() => void fireEvent.click(btn, { detail: 1 })); // the pointer's own click: ignored, not an empty bop
    expect(onScore.mock.calls.length).toBe(calls);
    expect(lastScore(onScore)).toBe(1);
  });

  it('a keyboard or assistive-tech click (detail 0) bops', () => {
    const { onScore } = setup();
    toTime(mole.at);
    act(() => void fireEvent.click(holes()[mole.hole]!, { detail: 0 }));
    expect(lastScore(onScore)).toBe(1);
  });

  it('a bee drops the score by 2, and the score never goes below 0', () => {
    // Floor: a bee stung with nothing scored stays at 0.
    const a = setup();
    let now = 0;
    const goto = (ms: number): void => {
      advance(ms - now);
      now = ms;
    };
    goto(bee.at + 40);
    fireEvent.click(holes()[bee.hole]!);
    expect(holes()[bee.hole]!.getAttribute('aria-label')).toMatch(/empty/);
    expect(lastScore(a.onScore)).toBe(0);
    cleanup();
    // Drop: bop every mole before the bee first, then sting.
    const b = setup();
    now = 0;
    for (const p of sch.filter((q) => q.at < bee.at && q.kind === 'mole')) {
      goto(p.at + 40);
      key(KEYS[p.hole]!);
    }
    goto(bee.at + 40);
    const before = lastScore(b.onScore);
    expect(before).toBeGreaterThan(2);
    fireEvent.click(holes()[bee.hole]!);
    expect(lastScore(b.onScore)).toBe(before - 2);
    expect(holes()[bee.hole]!.getAttribute('aria-label')).toMatch(/empty/);
  });

  it('replaces the live span for each announcement, so a repeat would be read again', () => {
    // Pop-ups 1 and 3 are both in hole 1, so the words repeat exactly.
    setup();
    let now = 0;
    const goto = (ms: number): void => {
      advance(ms - now);
      now = ms;
    };
    goto(sch[1]!.at + 40);
    const first = screen.getByTestId('bop-live').firstElementChild;
    expect(first?.textContent).toBe('Mole 2');
    goto(sch[3]!.at + 40); // the same hole again, the same words
    const second = screen.getByTestId('bop-live').firstElementChild;
    expect(second?.textContent).toBe('Mole 2');
    expect(second).not.toBe(first);
  });

  describe('live region throttle', () => {
    let now = 0;
    const goto = (ms: number): void => {
      advance(ms - now);
      now = ms;
    };
    beforeEach(() => {
      now = 0;
    });

    it('holds a pop-up that comes inside the 700 ms window, then says it when the window opens', () => {
      setup();
      // pop 12 (hole 5, 10738) is said at once; pop 13 (a bee in hole 4, 694 ms later) waits for the window.
      goto(sch[12]!.at + 40);
      expect(live()).toBe('Mole 6');
      goto(sch[13]!.at - 10);
      expect(live()).toBe('Mole 6');
      goto(sch[13]!.at + 140);
      expect(live()).toBe('Bee 5');
    });

    it('never changes the live text twice inside 700 ms, over a whole game', () => {
      setup();
      const seen: number[] = [];
      let last = screen.getByTestId('bop-live').firstElementChild;
      for (let ms = 16; ms <= DURATION; ms += 16) {
        goto(ms);
        const el = screen.getByTestId('bop-live').firstElementChild;
        if (el !== last) {
          seen.push(ms);
          last = el;
          expect(el?.textContent).toMatch(/^(Mole|Bee) [1-6]$/);
        }
      }
      expect(seen.length).toBeGreaterThan(10);
      expect(seen.length).toBeLessThan(sch.length); // some pending ones were overtaken
      for (let i = 1; i < seen.length; i++) expect(seen[i]! - seen[i - 1]!).toBeGreaterThanOrEqual(700 - 16);
    });

    it('drops a pending message whose pop-up is already gone', () => {
      setup();
      // pop 7 (hole 1) is said; pop 8 (hole 0, 642 ms later) is held back. Bopping it first means it is never said.
      goto(sch[7]!.at + 40);
      expect(live()).toBe('Mole 2');
      const said = screen.getByTestId('bop-live').firstElementChild;
      goto(sch[8]!.at + 40);
      expect(holes()[0]!.getAttribute('aria-label')).toBe('Hole 1, mole');
      key(KEYS[0]!);
      goto(sch[8]!.at + 300);
      expect(live()).toBe('Mole 2');
      expect(screen.getByTestId('bop-live').firstElementChild).toBe(said);
    });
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
