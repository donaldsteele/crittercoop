import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POND_RULES as R, KITCHEN_TUNING } from '../../data';
import type { KitchenViewProps } from './KitchenShell';
import { PondGame } from './PondGame';

const SEED = 99;
const DURATION = KITCHEN_TUNING.pond.durationMs;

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
  const view = render(<PondGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('pond-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string): void => void act(() => void fireEvent.keyDown(window, { key: k }));
const castButton = (): HTMLElement => screen.getByRole('button', { name: 'Cast' });
const zone = (): HTMLElement | null => screen.queryByTestId('pond-zone');
const pctOf = (el: HTMLElement, prop: 'left' | 'width'): number => parseFloat(el.style[prop]) / 100;
/** Advances frame by frame until the bobber is inside the zone (or `from` frames pass). */
function untilInZone(wantInside = true): void {
  for (let i = 0; i < 600; i++) {
    const z = zone();
    if (z) {
      const m = pctOf(screen.getByTestId('pond-marker'), 'left');
      const inside = m >= pctOf(z, 'left') && m <= pctOf(z, 'left') + pctOf(z, 'width');
      if (inside === wantInside) return;
    }
    advance(16);
  }
  throw new Error('never reached');
}

describe('PondGame', () => {
  it('renders a Cast button, the water with a bobber and a polite live region, and no zone yet', () => {
    setup();
    expect(castButton()).toBeTruthy();
    expect(screen.getByTestId('pond-marker')).toBeTruthy();
    expect(zone()).toBeNull();
    expect(screen.getByTestId('pond-live').getAttribute('aria-live')).toBe('polite');
  });

  it('the bobber moves along the bar', () => {
    setup();
    const x0 = pctOf(screen.getByTestId('pond-marker'), 'left');
    advance(500);
    expect(pctOf(screen.getByTestId('pond-marker'), 'left')).toBeGreaterThan(x0);
  });

  it('a bite shows the zone and announces "Bite!"', () => {
    setup();
    expect(live()).toBe('');
    advance(R.firstBiteMs + 60);
    expect(zone()).not.toBeNull();
    expect(live()).toBe('Bite!');
  });

  it('Space casts in the zone: score rises, the zone goes, "Caught a fish" is announced', () => {
    const { onScore } = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    key(' ');
    expect(lastScore(onScore)).toBe(1);
    expect(zone()).toBeNull();
    expect(live()).toBe('Caught a fish');
    advance(R.reelMs + 60);
    expect(live()).toBe('Bite!');
    expect(zone()).not.toBeNull();
  });

  it('Enter casts too, and a click with detail 0 (keyboard activation) casts', () => {
    const a = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    key('Enter');
    expect(lastScore(a.onScore)).toBe(1);
    cleanup();
    const b = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    act(() => void fireEvent.click(castButton(), { detail: 0 }));
    expect(lastScore(b.onScore)).toBe(1);
  });

  it('a cast outside the zone is a miss: no score (floored), Cast locks, a cast while locked does nothing', () => {
    const { onScore } = setup();
    advance(R.firstBiteMs + 60);
    untilInZone(false);
    key(' ');
    expect(lastScore(onScore)).toBe(0);
    expect(castButton().className).toContain('locked');
    expect(live()).toBe('Bite!'); // a miss is quiet
    advance(200);
    key(' '); // still locked: a cast does nothing, whatever the bobber is over
    expect(zone()).not.toBeNull();
    expect(lastScore(onScore)).toBe(0);
    advance(R.lockMs);
    expect(castButton().className).not.toContain('locked');
  });

  it('a touch casts on pointerdown, and the click that follows a pointer press does not cast again', () => {
    const { onScore } = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    act(() => void fireEvent.pointerDown(castButton(), { button: 0 }));
    expect(lastScore(onScore)).toBe(1);
    const calls = onScore.mock.calls.length;
    act(() => void fireEvent.click(castButton(), { detail: 1 }));
    expect(onScore.mock.calls.length).toBe(calls);
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore } = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    const at = screen.getByTestId('pond-marker').style.left;
    view.rerender(<PondGame {...props} running={false} />);
    advance(5000);
    key(' ');
    fireEvent.click(castButton(), { detail: 0 });
    expect(screen.getByTestId('pond-marker').style.left).toBe(at);
    expect(lastScore(onScore)).toBe(0);
    expect(props.onEnd).not.toHaveBeenCalled();
    view.rerender(<PondGame {...props} running={true} />);
    advance(32);
    untilInZone();
    key(' ');
    expect(lastScore(onScore)).toBe(1);
  });

  it('plays to onEnd with the score only, once, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    advance(R.firstBiteMs + 60);
    untilInZone();
    key(' ');
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(1);
    const calls = onScore.mock.calls.length;
    advance(1000);
    key(' ');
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
    expect(screen.getByTestId('pond-water').className).toContain('still');
  });

  it('the bobber is drawn like the other sprites: a block game-card-face holding its soft canvas, sized by the marker', () => {
    // (the face held a --cell of the games sheet; since the sheet is gone it holds a soft canvas the bobber is drawn on)
    setup();
    const face = screen.getByTestId('pond-marker').querySelector<HTMLElement>('.game-card-face')!;
    expect(face).toBeTruthy();
    expect(face.dataset.sprite).toBe('bobber');
    // (every PixelCanvas is a soft one now, so the class says nothing: the face holds its canvas)
    expect(face.querySelector(':scope > canvas.pixel-canvas')).toBeTruthy();
    // jsdom has no layout, so check the rule that gives the face a box: an inline span ignores aspect-ratio and is 0px tall.
    const css = readFileSync('src/ui/theme.css', 'utf8');
    expect(css).toMatch(/\.pond-marker \.game-card-face \{[^}]*display: block/);
    expect(css).toMatch(/\.pond-marker \{[^}]*width: 32px/);
    expect(css).toMatch(/\.game-card-face > \.pixel-canvas \{[^}]*display: block[^}]*width: 100%/);
  });
});
