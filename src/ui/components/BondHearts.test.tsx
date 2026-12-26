import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingCtx } from '../../test/recordingCtx';

/** The sprites drawn, in order, with the scale each was drawn at. */
const drawn = vi.hoisted((): string[] => []);
vi.mock('../../render/gameArt', async (importActual) => ({
  ...(await importActual<typeof import('../../render/gameArt')>()),
  drawGameSprite: (_c: unknown, key: string, _x: number, _y: number, scale: number) => { drawn.push(`${key}@${scale}`); },
}));

/** A fresh module each time, so the pictures it keeps start empty. */
const load = async () => (await import('./BondHearts')).BondHearts;

/** Each picture names the sprite last drawn on its canvas. */
const fakeUrl = () => `data:image/png;base64,${drawn.at(-1)?.split('@')[0]}`;

beforeEach(() => {
  vi.resetModules();
  drawn.length = 0;
  vi.stubGlobal('devicePixelRatio', 2);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => recordingCtx().ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(fakeUrl);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('BondHearts', () => {
  it('shows the soft heart for each step reached and the empty heart for the rest (♥ is not in the game font)', async () => {
    const BondHearts = await load();
    const { container } = render(<BondHearts value={30} />);
    const img = screen.getByRole('img', { name: 'Bond: Close, 30 of 100' });
    expect(img.textContent).not.toContain('♥');
    const hearts = [...img.querySelectorAll('i')];
    expect(hearts.map((i) => i.className)).toEqual(['on', 'on', '', '']);
    expect(hearts.map((i) => i.querySelector('img')?.getAttribute('src'))).toEqual([
      'data:image/png;base64,heart',
      'data:image/png;base64,heart',
      'data:image/png;base64,heartEmpty',
      'data:image/png;base64,heartEmpty',
    ]);
    // each picture drawn once, at 48 px for a DPR 2 screen (16 px × 3), and kept
    expect(drawn).toEqual(['heart@3', 'heartEmpty@3']);
    // no canvas on the page: the pet card's one canvas is its pet
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('keeps its label for screen readers and the hearts silent, and draws a kept picture only once', async () => {
    const BondHearts = await load();
    render(<BondHearts value={90} />);
    render(<BondHearts value={95} />);
    const imgs = screen.getAllByRole('img', { name: /^Bond: Best Friends, (90|95) of 100$/ });
    expect(imgs).toHaveLength(2);
    for (const hearts of imgs) {
      for (const i of hearts.querySelectorAll('i')) expect(i.getAttribute('aria-hidden')).toBe('true');
      for (const pic of hearts.querySelectorAll('img')) expect(pic.getAttribute('alt')).toBe('');
    }
    expect(drawn).toEqual(['heart@3']);
  });

  it('draws its pictures again at the new size when the screen density changes (a window moved to another screen), and keeps both', async () => {
    const BondHearts = await load();
    render(<BondHearts value={30} />);
    expect(drawn).toEqual(['heart@3', 'heartEmpty@3']); // 48 px at DPR 2
    cleanup();
    vi.stubGlobal('devicePixelRatio', 3);
    render(<BondHearts value={30} />);
    expect(drawn).toEqual(['heart@3', 'heartEmpty@3', 'heart@4.5', 'heartEmpty@4.5']); // 72 px at DPR 3
    cleanup();
    vi.stubGlobal('devicePixelRatio', 2);
    render(<BondHearts value={30} />);
    expect(drawn).toHaveLength(4); // back on the first screen: its pictures were kept
  });

  it('shows no picture where nothing can be drawn, and does not keep the miss', async () => {
    const BondHearts = await load();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => null);
    render(<BondHearts value={0} />);
    expect(document.querySelectorAll('.hearts img')).toHaveLength(4);
    for (const pic of document.querySelectorAll('.hearts img')) expect(pic.hasAttribute('src')).toBe(false);
    cleanup();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => recordingCtx().ctx as never);
    render(<BondHearts value={0} />);
    expect([...document.querySelectorAll('.hearts img')].map((p) => p.getAttribute('src')?.split(',')[1])).toEqual(['heart', 'heartEmpty', 'heartEmpty', 'heartEmpty']);
  });
});
