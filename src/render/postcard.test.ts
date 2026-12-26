import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, PLACES, TRINKETS } from '../data';
import { entry } from '../core/trinketFixtures';
import type { Backdrop } from '../core/postcard';
import type { SeasonKey } from '../data/seasons';
import { recordingCtx } from '../test/recordingCtx';
import { clearPictures, setCanvasFactory } from './soft/softCache';
import { rgba, softLook } from './soft/softKit';

const drawPetStill = vi.fn();
vi.mock('./petRenderer', () => ({ drawPetStill, drawsAdultArt: () => false, spriteSize: () => 48 }));
const drawExpeditionIcon = vi.fn();
vi.mock('./expeditionArt', () => ({ drawExpeditionIcon }));

const { POSTCARD_H, POSTCARD_W, SPOT_SCENES, drawPostcard, postcardReady } = await import('./postcard');

/**
 * A recording context (the soft scene paints straight on it: no pictures can be made) that also gives text a width,
 * so captions and footers are fitted: its text, every fillRect that is not on whole pixels (the border and labels'
 * are), and every op as one string.
 */
function fakeCtx() {
  const rec = recordingCtx();
  const raw = rec.ctx as unknown as { font: string; imageSmoothingEnabled: boolean; measureText: (t: string) => { width: number } };
  raw.font = '16px x';
  raw.imageSmoothingEnabled = true;
  raw.measureText = (t: string) => ({ width: Array.from(t).length * Number.parseInt(raw.font, 10) * 0.6 });
  rec.ops.length = 0;
  return {
    ctx: rec.ctx, raw, ops: rec.ops,
    get texts(): string[] { return rec.ops.filter((o) => o[0] === 'fillText').map((o) => String(o[1])); },
    get fractional(): unknown[][] { return rec.ops.filter((o) => o[0] === 'fillRect' && o.slice(1).some((n) => !Number.isInteger(n))); },
    get json(): string { return JSON.stringify(rec.ops); },
  };
}

/** Every colour a drawing used, lower case: flat fill and stroke styles and gradient stops. */
function coloursUsed(ops: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const o of ops) {
    if (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') && typeof o[2] === 'string') out.add(o[2].toLowerCase());
    if (o[0] === 'addColorStop') out.add(String(o[2]).toLowerCase());
  }
  return out;
}

beforeEach(() => {
  drawPetStill.mockClear();
  drawExpeditionIcon.mockClear();
  setCanvasFactory(() => undefined);
});
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('drawPostcard', () => {
  it('draws yard and every place without throwing, with a 40-char caption and a 24-char pet name', () => {
    expect(POSTCARD_W).toBe(1200);
    expect(POSTCARD_H).toBe(800);
    for (const p of PLACES) expect(SPOT_SCENES[p.id]).toBeDefined();
    const e = entry();
    e.pet.name = 'N'.repeat(24);
    const backdrops: Backdrop[] = [{ kind: 'yard' }, ...PLACES.map((p): Backdrop => ({ kind: 'spot', placeId: p.id }))];
    for (const backdrop of backdrops) {
      const c = fakeCtx();
      drawPostcard(c.ctx, { entry: e, coopName: 'C'.repeat(24), backdrop, caption: 'W'.repeat(40), date: Date.UTC(2026, 11, 8, 12) });
      // (changed, soft art phase 3, task 6: smoothing was forced off for the pixel sheets; every picture on the card is
      // soft and lands unscaled, so the card leaves it as it found it)
      expect(c.raw.imageSmoothingEnabled).toBe(true);
      expect(c.texts).toContain('W'.repeat(40));
      expect(c.texts.some((t) => t.startsWith(`${'N'.repeat(24)} · ${'C'.repeat(24)} · `) && t.endsWith(' · Critter Coop'))).toBe(true);
      expect(c.fractional).toEqual([]);
    }
    expect(drawPetStill).toHaveBeenCalledTimes(backdrops.length);
    // Spots have their place's icons as props; the yard has none.
    expect(drawExpeditionIcon.mock.calls.length).toBeGreaterThanOrEqual(2 * PLACES.length);
    for (const p of PLACES) expect(drawExpeditionIcon.mock.calls.some((c) => c[1] === p.key)).toBe(true);
  });

  it('the card and its caption label are soft: round-cornered, edged in a darker cream, with plum only for the text', () => {
    const plum = PALETTE[0]!.toLowerCase();
    const c = fakeCtx();
    drawPostcard(c.ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'yard' }, caption: 'Hi', date: 0 });
    // what is drawn outside the picture window: the card before it, the caption label and footer after it
    const names = c.ops.map((o) => o[0]);
    const frame = [...c.ops.slice(0, names.indexOf('save')), ...c.ops.slice(names.lastIndexOf('restore') + 1)];
    expect(frame.filter((o) => o[0] === 'fillRect')).toEqual([['fillRect', 0, 0, POSTCARD_W, POSTCARD_H]]);
    expect(frame.filter((o) => o[0] === 'arcTo').length).toBeGreaterThanOrEqual(5 * 4); // the card's face, the window's rim, the label's shadow, rim and face
    frame.forEach((o, i) => {
      if (o[0] !== 'set' || o[1] !== 'fillStyle' || String(o[2]).toLowerCase() !== plum) return;
      expect(frame.slice(i + 1).find((p) => p[0] === 'fill' || p[0] === 'fillRect' || p[0] === 'fillText')?.[0]).toBe('fillText');
    });
    expect(c.texts).toEqual(['Hi', expect.stringContaining(' · Critter Coop')]);
  });

  it('footer includes the trinket name when wearing', () => {
    const e = entry({ wearing: 11 });
    const c = fakeCtx();
    drawPostcard(c.ctx, { entry: e, coopName: 'Moon barn', backdrop: { kind: 'yard' }, caption: 'Hi', date: Date.UTC(2026, 11, 8, 12) });
    const name = TRINKETS.find((t) => t.id === 11)!.name;
    expect(c.texts.some((t) => t.startsWith(`Pip, wearing the ${name} · Moon barn · `) && t.endsWith(' · Critter Coop'))).toBe(true);
  });

  it('a dark spot glows lavender behind the pet; the yard does not', () => {
    const lavender = rgba(PALETTE[13]!, 0.85);
    const colours = (backdrop: Backdrop): Set<string> => {
      const c = fakeCtx();
      drawPostcard(c.ctx, { entry: entry(), coopName: 'M', backdrop, caption: 'Hi', date: 0 });
      return coloursUsed(c.ops);
    };
    expect(SPOT_SCENES[2]!.dark).toBe(true);
    expect(colours({ kind: 'spot', placeId: 2 })).toContain(lavender);
    expect(colours({ kind: 'yard' })).not.toContain(lavender);
  });

  it('a yard postcard with season winter paints the winter ground (the walkable world\'s snow); with no season it paints exactly as summer', () => {
    const card = (season?: SeasonKey) => {
      const c = fakeCtx();
      drawPostcard(c.ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'yard' }, caption: 'Hi', date: 0, ...(season ? { season } : {}) });
      return c;
    };
    expect(coloursUsed(card('winter').ops)).toContain(softLook('winter').grass[0].toLowerCase());
    expect(coloursUsed(card().ops)).not.toContain(softLook('winter').grass[0].toLowerCase());
    expect(card('winter').json).not.toEqual(card().json);
    expect(card('summer').json).toEqual(card().json);
    expect(card(undefined).json).toEqual(card().json);
  });

  it('SPOT_SCENES has a scene for every place, and a spot postcard ignores the season', () => {
    for (const p of PLACES) expect(SPOT_SCENES[p.id], p.key).toBeDefined();
    expect(SPOT_SCENES[5]).toEqual({ sky: PALETTE[10], haze: PALETTE[15], hill: PALETTE[11], ground: PALETTE[12], sunny: true, dark: false });
    const fills = (season?: SeasonKey): string => {
      const c = fakeCtx();
      drawPostcard(c.ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'spot', placeId: 5 }, caption: 'Hi', date: 0, ...(season ? { season } : {}) });
      return c.json;
    };
    expect(fills('winter')).toEqual(fills());
    expect(fills('spring')).toEqual(fills());
  });
});
describe('drawPostcard decor', () => {
  const placements = [{ slot: 0, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 8, decorId: 2 }];

  it('a yard postcard with no decor paints exactly as before; with decor its hilltop pieces go in the backdrop (on the hills) and every piece before the pet', async () => {
    vi.resetModules();
    const events: string[] = [];
    vi.doMock('./decorArt', () => ({
      drawBackDecor: () => {},
      groundDecor: (p: readonly { slot: number }[] | undefined, _w: number, _g: number, _p: number, row: string) =>
        (p ?? []).filter((x) => (row === 'back' ? x.slot >= 2 && x.slot <= 5 : x.slot >= 6)).map(() => ({ feet: 0, draw: () => { events.push(row); } })),
    }));
    vi.doMock('./soft/softScene', async (importActual) => {
      const actual = await importActual<typeof import('./soft/softScene')>();
      return {
        ...actual,
        drawSoftBackdrop: (...a: Parameters<typeof actual.drawSoftBackdrop>) => {
          events.push(a[5].back?.length ? `backdrop+${a[5].back.length}` : 'backdrop');
          actual.drawSoftBackdrop(...a);
        },
      };
    });
    const { drawPostcard: draw } = await import('./postcard');
    drawPetStill.mockImplementation(() => { events.push('pet'); });
    const o = { entry: entry(), coopName: 'M', backdrop: { kind: 'yard' } as Backdrop, caption: 'Hi', date: 0 };
    draw(fakeCtx().ctx, o);
    const plain = [...events];
    events.length = 0;
    draw(fakeCtx().ctx, { ...o, decor: [] });
    expect(events).toEqual(plain);
    expect(plain).toEqual(['backdrop', 'pet']);
    events.length = 0;
    draw(fakeCtx().ctx, { ...o, decor: placements });
    expect(events).toEqual(['backdrop+3', 'back', 'front', 'pet']);
    drawPetStill.mockReset();
    vi.doUnmock('./decorArt');
    vi.doUnmock('./soft/softScene');
  });

  it('a spot postcard ignores decor', () => {
    const fills = (decor?: typeof placements): string => {
      const c = fakeCtx();
      drawPostcard(c.ctx, { entry: entry(), coopName: 'M', backdrop: { kind: 'spot', placeId: 3 }, caption: 'Hi', date: 0, ...(decor ? { decor } : {}) });
      return c.json;
    };
    expect(fills(placements)).toEqual(fills());
  });
});

describe('postcardReady', () => {
  const placements = [{ slot: 0, decorId: 6 }, { slot: 3, decorId: 1 }, { slot: 8, decorId: 2 }];
  /** Pictures on recording canvases, each kept in `made`, and the 1 × 1 canvas softCache's finishPaint draws on. */
  function pictures(): HTMLCanvasElement[] {
    const made: HTMLCanvasElement[] = [];
    setCanvasFactory((w, h) => {
      if (w === 1 && h === 1) return { width: 1, height: 1, getContext: () => ({ drawImage() {} }) } as unknown as HTMLCanvasElement;
      const rec = recordingCtx();
      const c = { width: w, height: h, getContext: () => rec.ctx } as unknown as HTMLCanvasElement;
      (rec.ctx as { canvas: HTMLCanvasElement }).canvas = c;
      made.push(c);
      return c;
    });
    return made;
  }
  /** The backdrop pictures among them: the picture window's size, at the card's 1 device px per px. */
  const backdropsIn = (made: HTMLCanvasElement[]): HTMLCanvasElement[] => made.filter((c) => c.width === 1136 && c.height === 672);
  type Still = { backdrop: Backdrop; season?: SeasonKey; decor?: typeof placements };
  /** The calls postcardReady takes, each on a fresh card context, until it says ready. */
  const callsUntilReady = (o: Still): number => {
    let n = 1;
    while (!postcardReady(fakeCtx().ctx, o)) if (++n > 50) throw new Error('never ready');
    return n;
  };
  const card = (o: Still) => {
    const c = fakeCtx();
    drawPostcard(c.ctx, { entry: entry(), coopName: 'Moon barn', caption: 'Hi', date: 0, ...o });
    return c;
  };

  it('says not yet while the backdrop picture is painted, a few slices a call; once ready the card blits that very picture and paints no backdrop', () => {
    const made = pictures();
    const o: Still = { backdrop: { kind: 'yard' }, season: 'winter', decor: placements };
    expect(callsUntilReady(o)).toBeGreaterThanOrEqual(2); // never painted and drawn in one call
    const [pic, ...others] = backdropsIn(made);
    expect(others).toEqual([]);
    const c = card(o);
    expect(c.ops.filter((op) => op[0] === 'drawImage' && op[1] === pic)).toHaveLength(1);
    expect(backdropsIn(made)).toEqual([pic]);
    expect(postcardReady(fakeCtx().ctx, o)).toBe(true);
  });

  it('names the picture the card draws for every backdrop (the yard in each season, with and without decor, and every spot); another backdrop is not ready', () => {
    const made = pictures();
    const stills: Still[] = [
      { backdrop: { kind: 'yard' } },
      { backdrop: { kind: 'yard' }, season: 'autumn', decor: placements },
      ...PLACES.map((p): Still => ({ backdrop: { kind: 'spot', placeId: p.id }, season: 'winter' })),
    ];
    for (const o of stills) {
      clearPictures();
      made.length = 0;
      callsUntilReady(o);
      const pics = backdropsIn(made);
      expect(pics, JSON.stringify(o)).toHaveLength(1);
      card(o);
      expect(backdropsIn(made), JSON.stringify(o)).toEqual(pics);
    }
    expect(postcardReady(fakeCtx().ctx, { backdrop: { kind: 'yard' }, season: 'winter' })).toBe(false);
  });

  it('with no picture to be had (no 2D context), is ready at once', () => {
    expect(postcardReady(fakeCtx().ctx, { backdrop: { kind: 'yard' } })).toBe(true);
    expect(postcardReady(fakeCtx().ctx, { backdrop: { kind: 'spot', placeId: 2 } })).toBe(true);
  });
});
