import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { visitorAt } from '../../core/games/visitors';
import type { PetEntry } from '../../core/types';
import { GAME_TUNING, SNACK_FACES, VISITORS_RULES as R } from '../../data';
import type { GameViewProps } from './GameShell';
import { VisitorsGame } from './VisitorsGame';

const SEED = 4242;
const DURATION = GAME_TUNING.visitors.durationMs;
const v0 = visitorAt(SEED, 0);
const name = (f: number): string => SNACK_FACES[f]!;
const rightKey = String(v0.choices.indexOf(v0.wanted) + 1);
const wrongKey = String(v0.choices.findIndex((c) => c !== v0.wanted) + 1);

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
  const view = render(<VisitorsGame {...props} />);
  return { onScore, onEnd, props, view };
}
const liveEl = (): HTMLElement => screen.getByTestId('visitors-live');
const live = (): string => liveEl().textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
/** Advance to a little after the first visitor arrives, past quickFromMs so a right pick earns the quick bonus. */
const toVisitor = (): void => advance(R.gapMs + R.quickFromMs + 50);

describe('VisitorsGame', () => {
  it('renders the canvas, a polite live region and three snack buttons', () => {
    setup();
    expect(screen.getByRole('img', { name: /Visitors, score 0/ })).toBeTruthy();
    expect(liveEl().getAttribute('aria-live')).toBe('polite');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(v0.choices.map(name));
  });

  it('announces each new visitor with its wanted snack and choices', () => {
    setup();
    expect(live()).toBe('');
    toVisitor();
    expect(live()).toBe(`Wants ${name(v0.wanted)}. ${v0.choices.map((c, i) => `${i + 1} ${name(c)}`).join(', ')}.`);
    expect(live()).toBe('Wants Cake. 1 Honey, 2 Cake, 3 Beetle.'); // seed 4242's first visitor, spelled out
  });

  it('the key for the right snack scores and says Yum!', () => {
    const { onScore } = setup();
    toVisitor();
    key(rightKey);
    expect(lastScore(onScore)).toBe(R.rightPoints + R.quickBonus);
    expect(live()).toBe('Yum!');
  });

  it('a wrong snack scores nothing and says what it wanted', () => {
    const { onScore } = setup();
    toVisitor();
    key(wrongKey);
    expect(lastScore(onScore)).toBe(0);
    expect(live()).toBe(`Oh no, it wanted ${name(v0.wanted)}.`);
  });

  it('after a wrong snack, a visible line says the visitor left until the next one comes', () => {
    setup();
    toVisitor();
    expect(screen.queryByText(/The visitor left/)).toBeNull();
    key(wrongKey);
    expect(screen.getByText('The visitor left. The next one is on its way…')).toBeTruthy();
    // Still there while the wrong pick's wait runs (it saves no time), then gone when the next visitor arrives.
    advance(v0.patience - R.quickFromMs - 200);
    expect(screen.getByText(/The visitor left/)).toBeTruthy();
    advance(R.gapMs + R.quickFromMs + 300);
    expect(live()).toMatch(/^Wants /);
    expect(screen.queryByText(/The visitor left/)).toBeNull();
  });

  it('a right snack shows no "left" line', () => {
    setup();
    toVisitor();
    key(rightKey);
    expect(screen.queryByText(/The visitor left/)).toBeNull();
  });

  it('a button click picks, and a pick in the gap is ignored', () => {
    const { onScore } = setup();
    toVisitor();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name(v0.wanted)}$`) }));
    expect(lastScore(onScore)).toBe(3);
    const calls = onScore.mock.calls.length;
    key('1');
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(lastScore(onScore)).toBe(3);
    expect(live()).toBe('Yum!');
    expect(onScore.mock.calls.length).toBe(calls); // nothing was reported for the ignored picks
  });

  it('keys still work while a button has focus', () => {
    const { onScore } = setup();
    toVisitor();
    const btn = screen.getAllByRole('button')[0]!;
    btn.focus();
    act(() => void fireEvent.keyDown(btn, { key: rightKey }));
    expect(lastScore(onScore)).toBe(3);
  });

  it('a timeout announces the miss, then the next visitor is announced', () => {
    setup();
    toVisitor();
    advance(R.patienceStart);
    expect(live()).toBe(`Oh no, it wanted ${name(v0.wanted)}.`);
    advance(R.gapMs + 50);
    expect(live()).toMatch(/^Wants /);
  });

  it('re-announces an identical message: the live span is replaced each time', () => {
    setup();
    toVisitor();
    key(rightKey);
    const first = liveEl().firstElementChild;
    expect(live()).toBe('Yum!');
    // find the next visitor's right answer by reading the buttons against the announced snack
    advance(R.gapMs + 50);
    const v1 = visitorAt(SEED, 1);
    key(String(v1.choices.indexOf(v1.wanted) + 1));
    expect(live()).toBe('Yum!');
    expect(liveEl().firstElementChild).not.toBe(first);
  });

  it('with running=false, nothing advances and input is ignored; resuming picks up where it was', () => {
    const { onScore, onEnd, props, view } = setup({ running: false });
    advance(R.gapMs + 500);
    key(rightKey);
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(onScore).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(live()).toBe('');
    view.rerender(<VisitorsGame {...props} running />);
    advance(R.gapMs - 100); // only now does time start
    expect(live()).toBe('');
    advance(150);
    expect(live()).toMatch(/^Wants /);
    view.rerender(<VisitorsGame {...props} running={false} />);
    const said = live();
    advance(R.patienceStart * 2);
    key(rightKey);
    expect(live()).toBe(said);
    expect(lastScore(onScore)).toBe(0);
  });

  it('reaches onEnd exactly once at the duration', () => {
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

  it('can be played to the end with the keyboard alone, and reaches the top tier', () => {
    const { onEnd } = setup();
    for (let i = 0; i < 60; i++) {
      advance(R.gapMs + 700); // let the visitor arrive and "think"
      const v = visitorAt(SEED, i);
      key(String(v.choices.indexOf(v.wanted) + 1));
    }
    advance(DURATION);
    expect(onEnd).toHaveBeenCalledTimes(1);
    const { score, gaveUp } = onEnd.mock.calls[0]![0] as { score: number; gaveUp: boolean };
    expect(gaveUp).toBe(false);
    expect(score).toBeGreaterThanOrEqual(GAME_TUNING.visitors.tiers[1]);
  });
});
