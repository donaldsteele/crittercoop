import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANE_W, danceChart, laneOfX } from '../../core/games/dance';
import type { PetEntry } from '../../core/types';
import { DANCE_RULES, GAME_TUNING } from '../../data';
import { SWAY } from '../../render/habits';
import { ADULT_SIZE, BABY_SIZE } from '../../render/sprites';
import { STILL_REACH } from '../layout';
import { DanceGame, dancePetLeft } from './DanceGame';
import type { GameViewProps } from './GameShell';

const SEED = 4242;
const LANE_KEYS = ['ArrowLeft', 'ArrowDown', 'ArrowRight'];
const LANE_NAMES = ['Left', 'Middle', 'Right'];
const first = danceChart(SEED)[0]!;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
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
  const props: GameViewProps = {
    entry: {} as PetEntry, seed: SEED, giveUp: null, running: true, reducedMotion: false, onScore, onEnd, ...over,
  };
  const view = render(<DanceGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('dance-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
/** Advance to just when the first note is due. */
const toFirstNote = (): void => void act(() => void vi.advanceTimersByTime(first.at));

describe('DanceGame', () => {
  it('renders the canvas, a polite live region and three lane buttons', () => {
    setup();
    expect(screen.getByRole('img', { name: /Dance Off, score 0/ })).toBeTruthy();
    expect(screen.getByTestId('dance-live').getAttribute('aria-live')).toBe('polite');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(LANE_NAMES);
  });

  it('the lane key scores a note and the live region says Great', () => {
    const { onScore } = setup();
    toFirstNote();
    act(() => void fireEvent.keyDown(window, { key: LANE_KEYS[first.lane] }));
    expect(lastScore(onScore)).toBe(3);
    expect(live()).toBe('Great');
  });

  it('A S D work too', () => {
    const { onScore } = setup();
    toFirstNote();
    act(() => void fireEvent.keyDown(window, { key: ['a', 's', 'd'][first.lane] }));
    expect(lastScore(onScore)).toBe(3);
  });

  it('a wrong lane scores nothing and locks every lane briefly, so a quick correction does not count', () => {
    const { onScore } = setup();
    toFirstNote();
    const wrong = ['d', 'a', 's'][first.lane]!; // not the note's lane
    act(() => void fireEvent.keyDown(window, { key: wrong }));
    expect(lastScore(onScore)).toBe(0);
    expect(live()).toBe('');
    act(() => void fireEvent.keyDown(window, { key: ['a', 's', 'd'][first.lane] }));
    expect(lastScore(onScore)).toBe(0);
    expect(live()).toBe('');
  });

  it('a lane button scores (pointer, and keyboard activation)', () => {
    const { onScore } = setup();
    toFirstNote();
    const btn = screen.getByRole('button', { name: LANE_NAMES[first.lane]! });
    act(() => void fireEvent.pointerDown(btn, { button: 0 }));
    expect(lastScore(onScore)).toBe(3);
    // the click that follows a pointer press (detail 1) doesn't count twice
    act(() => void fireEvent.click(btn, { detail: 1 }));
    expect(lastScore(onScore)).toBe(3);
  });

  it('arrow keys still work while a lane button has focus', () => {
    const { onScore } = setup();
    toFirstNote();
    const btn = screen.getByRole('button', { name: LANE_NAMES[first.lane]! });
    btn.focus();
    act(() => void fireEvent.keyDown(btn, { key: LANE_KEYS[first.lane] }));
    expect(lastScore(onScore)).toBe(3);
  });

  it('the lanes are three equal columns across the whole canvas, one above each button', () => {
    expect(LANE_W * 3).toBe(DANCE_RULES.fieldW);
    expect([0, LANE_W - 0.1, LANE_W, 2 * LANE_W - 0.1, 2 * LANE_W, DANCE_RULES.fieldW - 0.1].map(laneOfX)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(laneOfX(-5)).toBe(0);
    expect(laneOfX(DANCE_RULES.fieldW + 5)).toBe(2);
  });

  it('a tap on the canvas presses the lane under the finger', () => {
    const { onScore } = setup();
    const canvas = screen.getByRole('img', { name: /Dance Off/ });
    // jsdom lays nothing out: pretend the canvas is shown at 3x
    Object.defineProperty(canvas, 'clientWidth', { value: DANCE_RULES.fieldW * 3 });
    Object.defineProperty(canvas, 'clientHeight', { value: DANCE_RULES.fieldH * 3 });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: DANCE_RULES.fieldW * 3, height: DANCE_RULES.fieldH * 3 } as DOMRect);
    toFirstNote();
    const wrong = (first.lane + 1) % 3;
    act(() => void fireEvent.pointerDown(canvas, { button: 0, clientX: (first.lane + 0.5) * LANE_W * 3, clientY: 100 }));
    expect(lastScore(onScore)).toBe(3);
    act(() => void fireEvent.pointerDown(canvas, { button: 0, clientX: (wrong + 0.5) * LANE_W * 3, clientY: 100 }));
    expect(lastScore(onScore)).toBe(3); // the other lane has no note: nothing
  });

  it('re-announces an identical judgement: the live span is replaced', () => {
    setup();
    const [n0, n1] = danceChart(SEED) as [{ at: number; lane: number }, { at: number; lane: number }];
    toFirstNote();
    act(() => void fireEvent.keyDown(window, { key: LANE_KEYS[n0.lane] }));
    const a = screen.getByTestId('dance-live').firstElementChild;
    expect(a?.textContent).toBe('Great');
    act(() => void vi.advanceTimersByTime(n1.at - n0.at));
    act(() => void fireEvent.keyDown(window, { key: LANE_KEYS[n1.lane] }));
    const b = screen.getByTestId('dance-live').firstElementChild;
    expect(b?.textContent).toBe('Great');
    expect(b).not.toBe(a);
  });

  it('after the end it stops reporting scores every frame', () => {
    const { onScore, onEnd } = setup();
    act(() => void vi.advanceTimersByTime(GAME_TUNING.dance.durationMs + 1000));
    expect(onEnd).toHaveBeenCalledTimes(1);
    const calls = onScore.mock.calls.length;
    act(() => void vi.advanceTimersByTime(2000));
    expect(onScore.mock.calls.length).toBe(calls);
  });

  it('announces a miss, and only the latest judgement', () => {
    setup();
    act(() => void vi.advanceTimersByTime(first.at + 300));
    expect(live()).toBe('Miss');
  });

  it('with running=false, nothing advances and input is ignored', () => {
    const { onScore, onEnd } = setup({ running: false });
    act(() => void vi.advanceTimersByTime(first.at));
    act(() => void fireEvent.keyDown(window, { key: LANE_KEYS[first.lane] }));
    act(() => void fireEvent.pointerDown(screen.getByRole('button', { name: LANE_NAMES[first.lane]! }), { button: 0 }));
    expect(onScore).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(live()).toBe('');
  });

  it('reaches onEnd exactly once at the duration', () => {
    const { onEnd } = setup();
    act(() => void vi.advanceTimersByTime(GAME_TUNING.dance.durationMs + 5000));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: false });
    act(() => void fireEvent.keyDown(window, { key: 'ArrowLeft' }));
    act(() => void vi.advanceTimersByTime(2000));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('a giving-up pet ends early with gaveUp', () => {
    const { onEnd } = setup({ giveUp: 5000, reducedMotion: true });
    act(() => void vi.advanceTimersByTime(6000));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: true });
  });

  it('can be played to the end with the keyboard alone', () => {
    const { onEnd } = setup();
    let elapsed = 0;
    for (const n of danceChart(SEED)) {
      act(() => void vi.advanceTimersByTime(n.at - elapsed));
      elapsed = n.at;
      act(() => void fireEvent.keyDown(window, { key: LANE_KEYS[n.lane] }));
    }
    act(() => void vi.advanceTimersByTime(GAME_TUNING.dance.durationMs - elapsed + 1000));
    expect(onEnd).toHaveBeenCalledTimes(1);
    const { score, gaveUp } = onEnd.mock.calls[0]![0] as { score: number; gaveUp: boolean };
    expect(gaveUp).toBe(false);
    expect(score).toBeGreaterThanOrEqual(GAME_TUNING.dance.tiers[1]);
  });
});

describe('dancePetLeft', () => {
  it('keeps the pet\'s art (its box, with STILL_REACH and a sway round it) on the field, in the right-hand lane', () => {
    for (const size of [BABY_SIZE, ADULT_SIZE]) {
      const x = dancePetLeft(size);
      expect(x + size + STILL_REACH + SWAY, `${size}`).toBeLessThanOrEqual(DANCE_RULES.fieldW);
      expect(x - STILL_REACH - SWAY, `${size}`).toBeGreaterThanOrEqual(2 * LANE_W);
    }
  });
});
