import { act, cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { entry } from '../../core/trinketFixtures';
import { HOP_RULES } from '../../data';
import { recordingCtx } from '../../test/recordingCtx';
import type { GameViewProps } from './GameShell';
import { HopGame } from './HopGame';

/** Every game sprite Hop draws, in order: its key, its box's top-left and its scale (16 × scale square). */
const sprites = vi.hoisted((): [string, number, number, number][] => []);

vi.mock('../../render/gameArt', async (importActual) => ({
  ...(await importActual<typeof import('../../render/gameArt')>()),
  drawGameSprite: (_c: unknown, key: string, x: number, y: number, scale: number) => { sprites.push([key, x, y, scale]); },
}));
// The pet and the backdrop are drawn elsewhere and tested there: here they draw nothing.
vi.mock('../../render/petRenderer', async (importActual) => ({
  ...(await importActual<typeof import('../../render/petRenderer')>()),
  drawPet: () => {},
  drawPetStill: () => {},
}));
vi.mock('../components/Scene', () => ({ drawBackdrop: () => {} }));

beforeEach(() => {
  sprites.length = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => recordingCtx().ctx as never);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const live = (): string => screen.getByTestId('hop-live').textContent ?? '';
/** The hearts of the last frame drawn: the last HOP_RULES.hearts heart sprites. */
const lastHearts = (): [string, number, number, number][] => sprites.filter(([k]) => k === 'heart' || k === 'heartEmpty').slice(-HOP_RULES.hearts);

describe('HopGame hearts', () => {
  it('shows a hollow heart for each heart lost, in its old box, a little smaller so the hearts keep a gap', () => {
    const props: GameViewProps = { entry: entry(), seed: 7, giveUp: null, running: true, reducedMotion: false, onScore: vi.fn(), onEnd: vi.fn() };
    render(<HopGame {...props} />);
    advance(50);
    expect(lastHearts().map(([k]) => k)).toEqual(['heart', 'heart', 'heart']);

    // nobody hops, so the first log or rock bumps the pet
    for (let t = 0; t < 20_000 && !/Bump!/.test(live()); t += 50) advance(50);
    expect(live()).toBe('Bump! 2 hearts left.');
    advance(50);
    const hearts = lastHearts();
    expect(hearts.map(([k]) => k)).toEqual(['heart', 'heart', 'heartEmpty']);
    hearts.forEach(([, x, y, scale], i) => {
      const size = 16 * scale;
      // centred in the old 16 px box at (i × 13, −1), and narrower than the 13 px step between boxes, with room to spare
      expect(x + size / 2).toBeCloseTo(i * 13 + 8, 9);
      expect(y + size / 2).toBeCloseTo(-1 + 8, 9);
      expect(size).toBeLessThan(16);
      expect(size).toBeGreaterThan(12);
    });
  });
});
