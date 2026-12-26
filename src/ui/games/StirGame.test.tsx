import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KITCHEN_TUNING, STIR_RULES as R } from '../../data';
import { ARROW_NAMES, stirStrokes } from '../../core/games/stir';
import type { KitchenViewProps } from './KitchenShell';
import { StirGame } from './StirGame';

const SEED = 99;
const DURATION = KITCHEN_TUNING.stir.durationMs;
const STROKES = stirStrokes(SEED);
const KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'] as const;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: Partial<KitchenViewProps> = {}) {
  const onScore = vi.fn();
  const onEnd = vi.fn();
  const props: KitchenViewProps = { seed: SEED, running: true, reducedMotion: false, onScore, onEnd, ...over };
  const view = render(<StirGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('stir-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const cueArrow = (): number | null => {
  const c = screen.queryByTestId('stir-cue');
  return c ? Number(c.getAttribute('data-arrow')) : null;
};
/** Runs the clock to `ms` into the round (frames of 16 ms may overshoot by a frame). */
let clock = 0;
const to = (ms: number): void => {
  advance(ms - clock);
  clock = ms;
};
beforeEach(() => { clock = 0; });

describe('StirGame', () => {
  it('renders the pot, the first arrow, four buttons and a polite live region', () => {
    setup();
    expect(screen.getByTestId('stir-stage')).toBeTruthy();
    expect(cueArrow()).toBe(STROKES[0]!.arrow);
    for (const n of ARROW_NAMES) expect(screen.getByRole('button', { name: n })).toBeTruthy();
    expect(screen.getByTestId('stir-live').getAttribute('aria-live')).toBe('polite');
  });

  it('each button shows the soft arrow turned its way, hidden from screen readers, and no glyph the game font lacks', () => {
    setup();
    const turns = ['rotate(-90deg)', 'rotate(0deg)', 'rotate(90deg)', 'rotate(180deg)'];
    ARROW_NAMES.forEach((n, a) => {
      const btn = screen.getByRole('button', { name: n });
      expect(btn.getAttribute('aria-label')).toBe(n);
      expect(btn.textContent).not.toMatch(/[←↑→↓]/);
      const face = btn.querySelector<HTMLElement>('[data-sprite="stirArrow"]');
      expect(face, n).not.toBeNull();
      expect(face!.getAttribute('aria-hidden')).toBe('true');
      expect(face!.style.transform).toBe(turns[a]);
    });
  });

  it('announces the next arrow once, not every frame', () => {
    setup();
    advance(16);
    expect(live()).toBe(ARROW_NAMES[STROKES[0]!.arrow]);
    const node = screen.getByTestId('stir-live').firstElementChild;
    advance(160);
    expect(screen.getByTestId('stir-live').firstElementChild).toBe(node); // same span: nothing new said
  });

  it('the ring closes in as the stroke nears', () => {
    setup();
    advance(16);
    const scale0 = parseFloat(screen.getByTestId('stir-ring').style.transform.replace('scale(', ''));
    to(STROKES[0]!.at - 100);
    const scale1 = parseFloat(screen.getByTestId('stir-ring').style.transform.replace('scale(', ''));
    expect(scale1).toBeLessThan(scale0);
  });

  it('the right arrow key on time scores, and the next arrow is announced', () => {
    const { onScore } = setup();
    to(STROKES[0]!.at);
    key(KEYS[STROKES[0]!.arrow]!);
    expect(lastScore(onScore)).toBe(R.greatPoints);
    expect(live()).toBe(ARROW_NAMES[STROKES[1]!.arrow]);
  });

  it('WASD and the on-screen buttons stir too', () => {
    const a = setup();
    to(STROKES[0]!.at);
    key(['a', 'w', 'd', 's'][STROKES[0]!.arrow]!);
    expect(lastScore(a.onScore)).toBe(R.greatPoints);
    cleanup();
    clock = 0;
    const b = setup();
    to(STROKES[0]!.at);
    act(() => void fireEvent.pointerDown(screen.getByRole('button', { name: ARROW_NAMES[STROKES[0]!.arrow] }), { button: 0 }));
    expect(lastScore(b.onScore)).toBe(R.greatPoints);
    const calls = b.onScore.mock.calls.length;
    act(() => void fireEvent.click(screen.getByRole('button', { name: ARROW_NAMES[STROKES[0]!.arrow] }), { detail: 1 }));
    expect(b.onScore.mock.calls.length).toBe(calls); // the click after a pointer press doesn't stir twice
    clock = 0;
    cleanup();
    const c = setup();
    to(STROKES[0]!.at);
    act(() => void fireEvent.click(screen.getByRole('button', { name: ARROW_NAMES[STROKES[0]!.arrow] }), { detail: 0 }));
    expect(lastScore(c.onScore)).toBe(R.greatPoints);
  });

  it('a wrong arrow scores nothing, locks the arrows quietly, and the lock ends', () => {
    const { onScore } = setup();
    to(STROKES[0]!.at);
    const said = live();
    key(KEYS[(STROKES[0]!.arrow + 1) % 4]!);
    expect(lastScore(onScore)).toBe(0);
    expect(screen.getByTestId('stir-stage').className).toContain('locked');
    expect(live()).toBe(said); // quiet
    key(KEYS[STROKES[0]!.arrow]!); // locked: ignored
    expect(lastScore(onScore)).toBe(0);
    to(STROKES[0]!.at + R.strayLockMs + 20);
    expect(screen.getByTestId('stir-stage').className).not.toContain('locked');
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore } = setup();
    to(STROKES[0]!.at - 200);
    view.rerender(<StirGame {...props} running={false} />);
    advance(5000);
    key(KEYS[STROKES[0]!.arrow]!);
    expect(lastScore(onScore)).toBe(0);
    expect(props.onEnd).not.toHaveBeenCalled();
    view.rerender(<StirGame {...props} running={true} />);
    advance(200);
    key(KEYS[STROKES[0]!.arrow]!);
    expect(lastScore(onScore)).toBeGreaterThan(0);
  });

  it('plays to onEnd with the score only, once, announces the result, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    to(STROKES[0]!.at);
    key(KEYS[STROKES[0]!.arrow]!);
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(R.greatPoints);
    expect(live()).toBe('Stirring done');
    const calls = onScore.mock.calls.length;
    key(KEYS[0]);
    expect(onScore.mock.calls.length).toBe(calls);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('reports seconds left with the score', () => {
    const { onScore } = setup();
    advance(2100);
    expect(onScore.mock.calls.at(-1)![1]).toBe(DURATION / 1000 - 2);
  });

  it('reduced motion holds the ring still but shows a filled "now" state in the window', () => {
    setup({ reducedMotion: true });
    advance(16);
    const ring = (): HTMLElement => screen.getByTestId('stir-ring');
    expect(ring().style.transform).toBe('');
    expect(ring().getAttribute('data-now')).toBe('false');
    to(STROKES[0]!.at - 300);
    expect(ring().style.transform).toBe('');
    expect(ring().getAttribute('data-now')).toBe('false');
    to(STROKES[0]!.at - 50);
    expect(ring().style.transform).toBe('');
    expect(ring().getAttribute('data-now')).toBe('true');
  });

  it('with motion the ring scales and also shows "now" in the window', () => {
    setup();
    to(STROKES[0]!.at - 300);
    expect(screen.getByTestId('stir-ring').style.transform).toMatch(/^scale\(/);
    expect(screen.getByTestId('stir-ring').getAttribute('data-now')).toBe('false');
    to(STROKES[0]!.at - 50);
    expect(screen.getByTestId('stir-ring').getAttribute('data-now')).toBe('true');
  });
});
