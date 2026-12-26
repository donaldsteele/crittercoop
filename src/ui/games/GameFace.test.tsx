import { cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingCtx } from '../../test/recordingCtx';
import { GameFace } from './GameFace';

/** The sprites drawn, in order. */
const drawn = vi.hoisted((): string[] => []);
vi.mock('../../render/gameArt', async (importActual) => ({
  ...(await importActual<typeof import('../../render/gameArt')>()),
  drawGameSprite: (_c: unknown, key: string) => { drawn.push(key); },
}));

beforeEach(() => {
  drawn.length = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => recordingCtx().ctx as never);
  vi.stubGlobal('requestAnimationFrame', () => 0); // draw once, on mount
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('GameFace', () => {
  it('is hidden from screen readers when asked (its button says what it is), and only then; its canvas never speaks', () => {
    const { container, rerender } = render(<GameFace sprite="berry" class="berry-fruit ripe" hidden />);
    const face = container.querySelector('span.game-card-face')!;
    expect(face.getAttribute('aria-hidden')).toBe('true');
    expect(face.className).toBe('game-card-face berry-fruit ripe');
    expect(face.getAttribute('data-sprite')).toBe('berry');
    expect(face.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
    rerender(<GameFace sprite="berry" />);
    expect(container.querySelector('span.game-card-face')!.hasAttribute('aria-hidden')).toBe(false);
    expect(container.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('canvas')!.hasAttribute('role')).toBe(false);
  });

  it('draws its sprite, and a new sprite (a card turned, a berry ripened) at once, on a new canvas', () => {
    const { container, rerender } = render(<GameFace sprite="card" />);
    const first = container.querySelector('canvas');
    expect(drawn).toEqual(['card']);
    rerender(<GameFace sprite="fish" />);
    const second = container.querySelector('canvas');
    expect(second).not.toBe(first);
    expect(drawn).toEqual(['card', 'fish']);
    expect(container.querySelector('span.game-card-face')!.getAttribute('data-sprite')).toBe('fish');
    // the same sprite again keeps its canvas
    rerender(<GameFace sprite="fish" />);
    expect(container.querySelector('canvas')).toBe(second);
  });
});
