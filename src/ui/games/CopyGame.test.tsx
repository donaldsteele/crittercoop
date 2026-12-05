import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAD_NAMES, copySequence, litMs, gapMs, showMs } from '../../core/games/copy';
import type { PetEntry } from '../../core/types';
import { COPY_RULES as R, GAME_TUNING } from '../../data';
import { CopyGame } from './CopyGame';
import type { GameViewProps } from './GameShell';

const SEED = 4242;
const DURATION = GAME_TUNING.copy.durationMs;
const seq = copySequence(SEED);
const KEYS = ['1', '2', '3', '4'];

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
  const view = render(<CopyGame {...props} />);
  return { onScore, onEnd, props, view };
}
const liveEl = (): HTMLElement => screen.getByTestId('copy-live');
const live = (): string => liveEl().textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const pads = (): HTMLElement[] => screen.getAllByRole('button');
/** Through the opening pause and round 1's show to the player's turn. */
const toTurn = (): void => advance(R.pauseMs + showMs(1) + 100);

describe('CopyGame', () => {
  it('renders the canvas, a polite live region and four named pads', () => {
    setup();
    expect(screen.getByRole('img', { name: /Copy Me, score 0/ })).toBeTruthy();
    expect(liveEl().getAttribute('aria-live')).toBe('polite');
    expect(pads().map((b) => b.textContent)).toEqual(['Leaf', 'Sky', 'Sun', 'Rose']);
  });

  it('announces Watch, the pad that lights (and shows it lit), then Your turn', () => {
    setup();
    advance(R.pauseMs + R.leadMs + 60);
    expect(live()).toBe(seq[0] === undefined ? '' : PAD_NAMES[seq[0]]);
    expect(pads()[seq[0]!]!.className).toContain('lit');
    expect(pads().filter((b) => b.className.includes('lit'))).toHaveLength(1);
    advance(litMs(1) + 10);
    expect(pads().some((b) => b.className.includes('lit'))).toBe(false);
    advance(gapMs(1) + 40);
    expect(live()).toBe('Your turn');
  });

  it('says Watch when the show begins', () => {
    setup();
    advance(R.pauseMs - 100);
    expect(live()).toBe('');
    advance(150);
    expect(live()).toBe('Watch');
    advance(R.leadMs + 50);
    expect(live()).toBe(PAD_NAMES[seq[0]!]);
  });

  it('ignores presses during the show', () => {
    const { onScore } = setup();
    advance(R.pauseMs + R.leadMs + 100);
    key(KEYS[seq[0]!]!);
    fireEvent.click(pads()[seq[0]!]!);
    expect(onScore.mock.calls.every((c) => c[0] === 0)).toBe(true);
    expect(live()).not.toMatch(/Round/);
  });

  it('the right key scores and finishes round 1; the live region says so', () => {
    const { onScore } = setup();
    toTurn();
    key(KEYS[seq[0]!]!);
    expect(lastScore(onScore)).toBe(2);
    expect(live()).toBe('Round 1 done');
  });

  it('the arrow keys press the pads (↑ Leaf, → Sky, ↓ Sun, ← Rose) and do not scroll', () => {
    const arrow = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
    const { onScore } = setup();
    toTurn();
    const ev = new KeyboardEvent('keydown', { key: arrow[seq[0]!]!, cancelable: true });
    act(() => void window.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(true);
    expect(lastScore(onScore)).toBe(2);
  });

  it('a click on the right pad scores; a focused pad still takes the keys', () => {
    const { onScore } = setup();
    toTurn();
    fireEvent.click(pads()[seq[0]!]!);
    expect(lastScore(onScore)).toBe(2);
    advance(R.pauseMs + showMs(2) + 100);
    const b = pads()[0]!;
    b.focus();
    act(() => void fireEvent.keyDown(b, { key: KEYS[seq[0]!]! }));
    expect(lastScore(onScore)).toBe(3);
  });

  it('a wrong press says Oops and replays the round; repeats are re-announced', () => {
    const { onScore } = setup();
    toTurn();
    key(KEYS[(seq[0]! + 1) % 4]!);
    expect(live()).toBe('Oops, watch again');
    expect(lastScore(onScore)).toBe(0);
    const first = liveEl().firstElementChild;
    advance(R.pauseMs + R.leadMs + 60);
    expect(live()).toBe(PAD_NAMES[seq[0]!]);
    expect(liveEl().firstElementChild).not.toBe(first);
  });

  it('identical consecutive pad names are announced again (the span is replaced)', () => {
    // find a seed-sequence where steps 0 and 1 repeat is not guaranteed, so check each lit step replaces the span
    setup();
    toTurn();
    key(KEYS[seq[0]!]!);
    advance(R.pauseMs + R.leadMs + 60);
    const a = liveEl().firstElementChild;
    advance(litMs(2) + gapMs(2));
    expect(liveEl().firstElementChild).not.toBe(a);
    expect(live()).toBe(PAD_NAMES[seq[1]!]);
  });

  it('three mistakes say Game over and end once with the score so far', () => {
    const { onEnd } = setup();
    for (let i = 0; i < R.maxMistakes; i++) {
      advance(R.pauseMs + showMs(1) + 100);
      key(KEYS[(seq[0]! + 1) % 4]!);
    }
    expect(live()).toBe('Game over');
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: false });
    key('1');
    advance(5000);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('with running=false, nothing advances and input is ignored; resuming picks up where it was', () => {
    const { onScore, onEnd, props, view } = setup({ running: false });
    advance(R.pauseMs + showMs(1) + 500);
    key('1');
    fireEvent.click(pads()[0]!);
    expect(onScore).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(live()).toBe('');
    view.rerender(<CopyGame {...props} running />);
    advance(R.pauseMs - 100); // only now does time start
    expect(live()).toBe('');
    toTurn();
    expect(live()).toBe('Your turn');
    view.rerender(<CopyGame {...props} running={false} />);
    advance(5000);
    key(KEYS[seq[0]!]!);
    fireEvent.click(pads()[seq[0]!]!);
    expect(live()).toBe('Your turn');
    expect(lastScore(onScore)).toBe(0);
  });

  it('shows the lit pad by style under reduced motion too', () => {
    setup({ reducedMotion: true });
    advance(R.pauseMs + R.leadMs + 60);
    expect(pads()[seq[0]!]!.className).toContain('lit');
  });

  it('reaches onEnd exactly once at the duration, even mid-round', () => {
    const { onEnd } = setup();
    advance(DURATION + 5000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: false });
    key('1');
    advance(2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('a giving-up pet ends early with gaveUp', () => {
    const { onEnd } = setup({ giveUp: 5000, reducedMotion: true });
    advance(6000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: true });
  });

  it('can be played with the keyboard alone, round after round', () => {
    const { onEnd, onScore } = setup();
    for (let round = 1; round <= 5; round++) {
      advance(R.pauseMs + showMs(round) + 100);
      for (let i = 0; i < round; i++) key(KEYS[seq[i]!]!);
    }
    expect(lastScore(onScore)).toBe(30);
    advance(DURATION);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0].score).toBeGreaterThanOrEqual(GAME_TUNING.copy.tiers[0]);
  });
});
