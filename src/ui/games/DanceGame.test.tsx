import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { danceChart } from '../../core/games/dance';
import type { PetEntry } from '../../core/types';
import { GAME_TUNING } from '../../data';
import { DanceGame } from './DanceGame';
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

  it('A S D work too, and a wrong lane scores nothing', () => {
    const { onScore } = setup();
    toFirstNote();
    const wrong = ['d', 'a', 's'][first.lane]!; // not the note's lane
    act(() => void fireEvent.keyDown(window, { key: wrong }));
    expect(lastScore(onScore)).toBe(0);
    expect(live()).toBe('');
    act(() => void fireEvent.keyDown(window, { key: ['a', 's', 'd'][first.lane] }));
    expect(lastScore(onScore)).toBe(3);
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
