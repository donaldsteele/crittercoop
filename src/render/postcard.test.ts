import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, PLACES, TRINKETS } from '../data';
import { entry } from '../core/trinketFixtures';
import type { Backdrop } from '../core/postcard';
import type { SeasonKey } from '../data/seasons';

const drawPetStill = vi.fn();
vi.mock('./petRenderer', () => ({ drawPetStill, drawsAdultArt: () => false, spriteSize: () => 48 }));
const drawExpeditionIcon = vi.fn();
vi.mock('./expeditionArt', () => ({ drawExpeditionIcon }));

const { POSTCARD_H, POSTCARD_W, SPOT_SCENES, drawPostcard } = await import('./postcard');

/** A context that records text and checks every fill stays on whole pixels. */
function fakeCtx() {
  const texts: string[] = [];
  const fractional: number[][] = [];
  const ctx = {
    imageSmoothingEnabled: true, fillStyle: '', font: '16px x', textAlign: 'left', textBaseline: 'alphabetic',
    fillRect: (...r: number[]) => { if (r.some((n) => !Number.isInteger(n))) fractional.push(r); },
    fillText: (t: string) => { texts.push(t); },
    measureText: (t: string) => ({ width: Array.from(t).length * Number.parseInt(ctx.font, 10) * 0.6 }),
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, rect() {}, clip() {}, setTransform() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx, texts, fractional };
}

beforeEach(() => { drawPetStill.mockClear(); drawExpeditionIcon.mockClear(); });

describe('drawPostcard', () => {
  it('draws yard and every place without throwing, with a 40-char caption and a 24-char pet name', () => {
    expect(POSTCARD_W).toBe(1200);
    expect(POSTCARD_H).toBe(800);
    for (const p of PLACES) expect(SPOT_SCENES[p.id]).toBeDefined();
    const e = entry();
    e.pet.name = 'N'.repeat(24);
    const backdrops: Backdrop[] = [{ kind: 'yard' }, ...PLACES.map((p): Backdrop => ({ kind: 'spot', placeId: p.id }))];
    for (const backdrop of backdrops) {
      const { ctx, raw, texts, fractional } = fakeCtx();
      drawPostcard(ctx, { entry: e, coopName: 'C'.repeat(24), backdrop, caption: 'W'.repeat(40), date: Date.UTC(2026, 11, 8, 12) });
      expect(raw.imageSmoothingEnabled).toBe(false);
      expect(texts).toContain('W'.repeat(40));
      expect(texts.some((t) => t.startsWith(`${'N'.repeat(24)} · ${'C'.repeat(24)} · `) && t.endsWith(' · Critter Coop'))).toBe(true);
      expect(fractional).toEqual([]);
    }
    expect(drawPetStill).toHaveBeenCalledTimes(backdrops.length);
    // Spots have their place's icons as props; the yard has none.
    expect(drawExpeditionIcon.mock.calls.length).toBeGreaterThanOrEqual(2 * PLACES.length);
    for (const p of PLACES) expect(drawExpeditionIcon.mock.calls.some((c) => c[1] === p.key)).toBe(true);
  });

  it('footer includes the trinket name when wearing', () => {
    const e = entry({ wearing: 11 });
    const { ctx, texts } = fakeCtx();
    drawPostcard(ctx, { entry: e, coopName: 'Moon barn', backdrop: { kind: 'yard' }, caption: 'Hi', date: Date.UTC(2026, 11, 8, 12) });
    const name = TRINKETS.find((t) => t.id === 11)!.name;
    expect(texts.some((t) => t.startsWith(`Pip, wearing the ${name} · Moon barn · `) && t.endsWith(' · Critter Coop'))).toBe(true);
  });

  it('a dark spot glows lavender behind the pet; the yard does not', () => {
    const lavender = PALETTE[13]!;
    const fills = (backdrop: Backdrop): string[] => {
      const { ctx, raw } = fakeCtx();
      const seen: string[] = [];
      const fill = raw.fillRect;
      raw.fillRect = (...r: number[]) => { seen.push(raw.fillStyle); fill(...r); };
      drawPostcard(ctx, { entry: entry(), coopName: 'M', backdrop, caption: 'Hi', date: 0 });
      return seen;
    };
    expect(SPOT_SCENES[2]!.dark).toBe(true);
    expect(fills({ kind: 'spot', placeId: 2 })).toContain(lavender);
    expect(fills({ kind: 'yard' })).not.toContain(lavender);
  });

  it('a yard postcard with season winter paints the winter ground colour; with no season it paints exactly as before', () => {
    const fills = (season?: SeasonKey): string[] => {
      const { ctx, raw } = fakeCtx();
      const seen: string[] = [];
      const fill = raw.fillRect;
      raw.fillRect = (...r: number[]) => { seen.push(`${raw.fillStyle} ${r.join(',')}`); fill(...r); };
      drawPostcard(ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'yard' }, caption: 'Hi', date: 0, ...(season ? { season } : {}) });
      return seen;
    };
    const snow = PALETTE[2]!; // winter's cream ground
    const colours = (s: string[]): Set<string> => new Set(s.map((x) => x.split(' ')[0]!));
    expect(colours(fills('winter'))).toContain(snow);
    expect(fills('winter')).not.toEqual(fills());
    expect(fills('summer')).toEqual(fills());
    expect(fills(undefined)).toEqual(fills());
  });

  it('SPOT_SCENES has a scene for every place, and a spot postcard ignores the season', () => {
    for (const p of PLACES) expect(SPOT_SCENES[p.id], p.key).toBeDefined();
    expect(SPOT_SCENES[5]).toEqual({ sky: PALETTE[10], haze: PALETTE[15], hill: PALETTE[11], ground: PALETTE[12], sunny: true, dark: false });
    const fills = (season?: SeasonKey): string[] => {
      const { ctx, raw } = fakeCtx();
      const seen: string[] = [];
      const fill = raw.fillRect;
      raw.fillRect = (...r: number[]) => { seen.push(`${raw.fillStyle} ${r.join(',')}`); fill(...r); };
      drawPostcard(ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'spot', placeId: 5 }, caption: 'Hi', date: 0, ...(season ? { season } : {}) });
      return seen;
    };
    expect(fills('winter')).toEqual(fills());
    expect(fills('spring')).toEqual(fills());
  });
});
describe('drawPostcard decor', () => {
  const placements = [{ slot: 0, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 8, decorId: 2 }];

  it('a yard postcard with no decor paints exactly as before; with decor it draws back pieces before the hills and every piece before the pet', async () => {
    vi.resetModules();
    const events: string[] = [];
    vi.doMock('./decorArt', () => ({
      drawBackDecor: (_c: unknown, p?: readonly unknown[]) => { if (p && p.length > 0) events.push('back'); },
      groundDecor: (p: readonly { slot: number }[] | undefined, _w: number, _g: number, _p: number, row: string) =>
        (p ?? []).filter((x) => (row === 'back' ? x.slot >= 2 && x.slot <= 5 : x.slot >= 6)).map(() => ({ feet: 0, draw: () => { events.push(row); } })),
    }));
    vi.doMock('./scenery', async (importActual) => {
      const actual = await importActual<typeof import('./scenery')>();
      return { ...actual, drawHills: (...a: Parameters<typeof actual.drawHills>) => { events.push('hills'); actual.drawHills(...a); }, drawGround: (...a: Parameters<typeof actual.drawGround>) => { events.push('ground'); actual.drawGround(...a); } };
    });
    const { drawPostcard: draw } = await import('./postcard');
    drawPetStill.mockImplementation(() => { events.push('pet'); });
    const o = { entry: entry(), coopName: 'M', backdrop: { kind: 'yard' } as Backdrop, caption: 'Hi', date: 0 };
    draw(fakeCtx().ctx, o);
    const plain = [...events];
    events.length = 0;
    draw(fakeCtx().ctx, { ...o, decor: [] });
    expect(events).toEqual(plain);
    expect(plain).toEqual(['hills', 'ground', 'pet']);
    events.length = 0;
    draw(fakeCtx().ctx, { ...o, decor: placements });
    expect(events).toEqual(['back', 'hills', 'ground', 'back', 'front', 'pet']);
    drawPetStill.mockReset();
    vi.doUnmock('./decorArt');
    vi.doUnmock('./scenery');
  });

  it('a spot postcard ignores decor', () => {
    const fills = (decor?: typeof placements): string[] => {
      const { ctx, raw } = fakeCtx();
      const seen: string[] = [];
      const fill = raw.fillRect;
      raw.fillRect = (...r: number[]) => { seen.push(`${raw.fillStyle} ${r.join(',')}`); fill(...r); };
      drawPostcard(ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'spot', placeId: 3 }, caption: 'Hi', date: 0, ...(decor ? { decor } : {}) });
      return seen;
    };
    expect(fills(placements)).toEqual(fills());
  });
});
