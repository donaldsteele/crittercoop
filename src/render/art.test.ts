// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { HATS, PALETTE, SNACK_FACES, SPECIES, getHat } from '../data';
import { HAT_ANCHORS } from '../data/hatAnchors';
import type { Stage } from '../core/types';
import { ADULT_ART_SIZE, ADULT_FRAME_ORDER, BABY_ART_SIZE, EGG_ART_SIZE, EGG_FRAME_ORDER, FRAME_ORDER, SHEET_FRAME_ORDER, indexFromRgba } from './sprites';
import { EXPEDITION_ICONS } from './expeditionArt';
import { GAME_SPRITES, faceSprite } from './gameArt';
import { ADULT_ART, ART_PENDING, EGG_ART } from './petRenderer';
import { HAT_CELL, HAT_RISE, HAT_SIDE, hatAnchor } from './hats';
import type { FrameKey } from './sprites';

const root = new URL('../../public/', import.meta.url);

// Species in ART_PENDING (petRenderer) would have no sheets yet, so the sheet tests skip them. It is empty now.
const WITH_ART = SPECIES.filter((s) => !ART_PENDING.has(s.key));

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

/** Role indices of frame `f` (size × size, a baby frame by default) cut out of a horizontal sheet. */
function frameIndices(png: PNG, f: number, size = BABY_ART_SIZE): Uint8Array {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const start = (y * png.width + f * size) * 4;
    rgba.set(png.data.subarray(start, start + size * 4), y * size * 4);
  }
  return indexFromRgba(rgba, size, size);
}

describe('pet sprite sheets', () => {
  it('every species has a 288×32 sheet: six 32×32 pet frames, then three pattern masks', () => {
    for (const s of WITH_ART) {
      const png = readPng(`sprites/${s.key}.png`);
      expect([s.key, png.width, png.height]).toEqual([s.key, BABY_ART_SIZE * SHEET_FRAME_ORDER.length, BABY_ART_SIZE]);
    }
  });

  it('the pipeline writes the baby frames in SHEET_FRAME_ORDER', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { BABY_FRAMES } = (await import(/* @vite-ignore */ script)) as { BABY_FRAMES: string[] };
    expect(BABY_FRAMES).toEqual([...SHEET_FRAME_ORDER]);
  });

  it('the egg sheet is 96×32', () => {
    const png = readPng('sprites/egg.png');
    expect([png.width, png.height]).toEqual([EGG_ART_SIZE * EGG_FRAME_ORDER.length, EGG_ART_SIZE]);
  });

  // Spec 5.9 (PF13): every hybrid has its own egg, drawn by hand in role key colours like the shared egg.
  // Checked against the grid files on disk, not against EGG_ART's own definition.
  it('every art/sprites/eggs/*.txt is an EGG_ART key, and every EGG_ART key has a grid file', () => {
    const grids = readdirSync(new URL('../../art/sprites/eggs/', import.meta.url))
      .filter((f) => f.endsWith('.txt'))
      .map((f) => f.slice(0, -'.txt'.length));
    expect(grids.length).toBeGreaterThan(0);
    expect([...grids].sort()).toEqual([...EGG_ART].sort());
  });

  it('every species has its art, so every hybrid has its own egg', () => {
    expect([...ART_PENDING]).toEqual([]);
    expect(EGG_ART).toEqual(SPECIES.filter((s) => s.kind === 'hybrid').map((s) => s.key));
  });

  it.each(EGG_ART)('each hybrid egg sheet is 96×32, outlined in every frame, and not the shared egg: %s', (key) => {
    const png = readPng(`sprites/${key}-egg.png`);
    expect([png.width, png.height]).toEqual([EGG_ART_SIZE * EGG_FRAME_ORDER.length, EGG_ART_SIZE]);
    expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height)).not.toThrow();
    const shared = readPng('sprites/egg.png');
    EGG_FRAME_ORDER.forEach((f, i) => {
      const px = frameIndices(png, i, EGG_ART_SIZE);
      expect(px.includes(1), `${key} ${f} has an outline`).toBe(true);
      expect(Array.from(px), `${key} ${f}`).not.toEqual(Array.from(frameIndices(shared, i, EGG_ART_SIZE)));
    });
  });

  it('every pixel is a role key colour or transparent', () => {
    for (const key of [...WITH_ART.map((s) => s.key), 'egg']) {
      const png = readPng(`sprites/${key}.png`);
      expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height), key).not.toThrow();
    }
  });

  // Since v0.5.0 a baby's pattern is drawn from its sheet's mask frame, as an adult's is (the species' own
  // pattern pixels are on the retired 16×16 art).
  it.each(WITH_ART.map((s) => s.key))('each baby mask is non-empty, holds only the pattern role, and sits on idle0 off the outline: %s', (key) => {
    const species = SPECIES.find((s) => s.key === key)!;
    const png = readPng(`sprites/${key}.png`);
    const idle0 = frameIndices(png, 0);
    for (const n of [1, 2, 3]) {
      expect(species.patterns.some((p) => p.id === n), `${key} has pattern ${n}`).toBe(true);
      const mask = frameIndices(png, SHEET_FRAME_ORDER.indexOf(`pattern${n}` as never));
      expect(mask.some((v) => v !== 0), `${key} pattern${n} is empty`).toBe(true);
      mask.forEach((v, i) => {
        if (v === 0) return;
        const at = `${key} pattern${n} at (${i % BABY_ART_SIZE}, ${Math.floor(i / BABY_ART_SIZE)})`;
        expect(v, at).toBe(7);
        expect(idle0[i], at).not.toBe(0);
        expect(idle0[i], at).not.toBe(1);
      });
    }
  });

  it.each(WITH_ART.map((s) => s.key).filter((key) => SPECIES.find((s) => s.key === key)!.patterns.some((p) => p.key === 'socks')))('a baby socks mask covers no outline pixel in any frame: %s', (key) => {
    const species = SPECIES.find((s) => s.key === key)!;
    const png = readPng(`sprites/${key}.png`);
    const socks = species.patterns.find((p) => p.key === 'socks')!;
    const mask = frameIndices(png, SHEET_FRAME_ORDER.indexOf(`pattern${socks.id}` as never));
    FRAME_ORDER.forEach((f, fi) => {
      const pixels = frameIndices(png, fi);
      mask.forEach((v, i) => {
        if (v !== 0) expect(pixels[i], `${key} socks on ${f} at (${i % BABY_ART_SIZE}, ${Math.floor(i / BABY_ART_SIZE)})`).not.toBe(1);
      });
    });
  });
});

/** Every opaque pixel is fully opaque and a palette colour (so never black). */
function expectPaletteOnly(png: PNG, name: string): void {
  const palette = new Set(PALETTE.map((hex) => hex.slice(1)));
  for (let i = 0; i < png.width * png.height; i++) {
    const a = png.data[i * 4 + 3];
    if (a === 0) continue;
    const hex = Array.from(png.data.subarray(i * 4, i * 4 + 3), (v) => v.toString(16).padStart(2, '0')).join('');
    const where = `${name}: #${hex} at ${i % png.width},${Math.floor(i / png.width)}`;
    expect(a, where).toBe(255);
    expect(palette.has(hex), where).toBe(true);
  }
}

/** Number of opaque pixels in square cell `c` (side `size`) of a horizontal sheet. */
function opaqueInCell(png: PNG, c: number, size: number): number {
  let n = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (png.data[(y * png.width + c * size + x) * 4 + 3] !== 0) n++;
  }
  return n;
}

describe('overlays and icons', () => {
  it('the overlay sheet is 64×16 and drawn in palette colours', () => {
    const png = readPng('sprites/overlays.png');
    expect([png.width, png.height]).toEqual([64, 16]);
    expectPaletteOnly(png, 'overlays');
  });

  it.each([
    ['sprites/spar.png', 16, 8], // pounce, guard, trick, flinch, hit, crit, ribbon, shield
    ['sprites/arena.png', 32, 6], // thunder, the-dark, water, loud-noises, bugs, ghosts
    ['sprites/expedition.png', 32, 7], // mossy-woods, crystal-caves, cloud-peaks, sunken-shore, note, signpost, old-orchard
    ['sprites/games.png', 32, GAME_SPRITES.length], // berry, fish, honey, beetle, cake, puff, pebble, star, log, rock, card, heart, note, visitor, mole, bee, hole, bush, berryGreen, bobber, tuft, mushroom, thorn, stirPot, stirArrow
  ])('%s is a row of %i px cells (%i of them) in palette colours, none empty', (path, size, cells) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size * cells, size]);
    expectPaletteOnly(png, path);
    for (let c = 0; c < cells; c++) expect(opaqueInCell(png, c, size), `${path} cell ${c}`).toBeGreaterThan(0);
  });

  it.each([
    ['icons/icon-192.png', 192],
    ['icons/icon-512.png', 512],
    ['icons/icon-maskable-512.png', 512],
    ['icons/apple-touch-icon.png', 180],
  ])('%s is %i square and opaque', (path, size) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size, size]);
    for (let i = 3; i < png.data.length; i += 4) expect(png.data[i]).toBe(255);
  });
});

describe('game sprites', () => {
  const cellPixels = (png: PNG, c: number): string => {
    const rows: string[] = [];
    for (let y = 0; y < 32; y++) rows.push(png.data.subarray((y * png.width + c * 32) * 4, (y * png.width + c * 32 + 32) * 4).join(','));
    return rows.join(';');
  };

  it('--cells in theme.css (the .game-card-face sheet width) equals GAME_SPRITES.length, the one source of the count', () => {
    const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
    const found = [...css.matchAll(/--cells:\s*(\d+)\s*;/g)].map((m) => Number(m[1]));
    expect(found).toEqual([GAME_SPRITES.length]);
  });

  it('the first six GAME_SPRITES are the snack faces', () => {
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
    expect(() => faceSprite(6)).toThrow(RangeError);
  });

  it('the six face cells are pairwise different', () => {
    const png = readPng('sprites/games.png');
    const cells = new Set(SNACK_FACES.map((_, c) => cellPixels(png, c)));
    expect(cells.size).toBe(6);
  });
});

// Every species has adult art (none is pending any more).
const ADULT_DONE = WITH_ART.map((s) => s.key);
const OUTLINE = 1, EYE = 5, SHINE = 6, PATTERN = 7;

describe('adult sprite sheets', () => {
  const adult = (key: string) => readPng(`sprites/${key}-adult.png`);
  const frame = (key: string, f: string) => frameIndices(adult(key), ADULT_FRAME_ORDER.indexOf(f as never), ADULT_ART_SIZE);

  it('the pipeline writes the frames in ADULT_FRAME_ORDER', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { ADULT_FRAMES } = (await import(/* @vite-ignore */ script)) as { ADULT_FRAMES: string[] };
    expect(ADULT_FRAMES).toEqual([...ADULT_FRAME_ORDER]);
  });

  it('the renderer fetches exactly the finished adult sheets (ADULT_ART)', () => {
    expect([...ADULT_ART].sort()).toEqual([...ADULT_DONE].sort());
  });

  it.each(ADULT_DONE)('each finished adult sheet is 432×48 and uses only role key colours: %s', (key) => {
    const png = adult(key);
    expect([png.width, png.height]).toEqual([ADULT_ART_SIZE * ADULT_FRAME_ORDER.length, ADULT_ART_SIZE]);
    expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height)).not.toThrow();
  });

  it.each(ADULT_DONE)("adult frames are non-empty and idle0 differs from the baby's idle0 scaled: %s", (key) => {
    for (const f of FRAME_ORDER) expect(frame(key, f).some((v) => v !== 0), `${key} ${f}`).toBe(true);
    const baby = frameIndices(readPng(`sprites/${key}.png`), 0);
    const scaled = new Uint8Array(ADULT_ART_SIZE * ADULT_ART_SIZE);
    for (let y = 0; y < ADULT_ART_SIZE; y++) {
      for (let x = 0; x < ADULT_ART_SIZE; x++) scaled[y * ADULT_ART_SIZE + x] = baby[Math.floor(y / 1.5) * BABY_ART_SIZE + Math.floor(x / 1.5)]!;
    }
    expect(Array.from(frame(key, 'idle0'))).not.toEqual(Array.from(scaled));
  });

  it.each(ADULT_DONE)('each adult mask matches a pattern and sits on idle0: %s', (key) => {
    const species = SPECIES.find((s) => s.key === key)!;
    const idle0 = frame(key, 'idle0');
    for (const n of [1, 2, 3]) {
      expect(species.patterns.some((p) => p.id === n), `${key} has pattern ${n}`).toBe(true);
      const mask = frame(key, `pattern${n}`);
      expect(mask.some((v) => v !== 0), `${key} pattern${n} is empty`).toBe(true);
      mask.forEach((v, i) => {
        if (v !== 0) expect(idle0[i], `${key} pattern${n} at (${i % ADULT_ART_SIZE}, ${Math.floor(i / ADULT_ART_SIZE)})`).not.toBe(0);
      });
    }
  });

  it.each(ADULT_DONE)('no mask covers an outline pixel of idle0: %s', (key) => {
    const idle0 = frame(key, 'idle0');
    for (const n of [1, 2, 3]) {
      frame(key, `pattern${n}`).forEach((v, i) => {
        if (v !== 0) expect(idle0[i], `${key} pattern${n} at (${i % ADULT_ART_SIZE}, ${Math.floor(i / ADULT_ART_SIZE)})`).not.toBe(OUTLINE);
      });
    }
  });

  const socksOf = (key: string) => SPECIES.find((s) => s.key === key)!.patterns.find((p) => p.key === 'socks');
  it.each(ADULT_DONE.filter((key) => socksOf(key)))('a socks mask covers no outline pixel in any frame, even when the body is raised: %s', (key) => {
    const socks = socksOf(key)!;
    const mask = frame(key, `pattern${socks.id}`);
    for (const f of FRAME_ORDER) {
      const pixels = frame(key, f);
      mask.forEach((v, i) => {
        if (v !== 0) expect(pixels[i], `${key} socks on ${f} at (${i % ADULT_ART_SIZE}, ${Math.floor(i / ADULT_ART_SIZE)})`).not.toBe(OUTLINE);
      });
    }
  });

  it.each(ADULT_DONE)('masks hold only the pattern role: %s', (key) => {
    for (const n of [1, 2, 3]) {
      for (const v of frame(key, `pattern${n}`)) expect([0, PATTERN], `${key} pattern${n}`).toContain(v);
    }
  });

  it.each(ADULT_DONE)('the eyes change between idle0 and idle1, and nothing else does: %s', (key) => {
    const open = frame(key, 'idle0');
    const shut = frame(key, 'idle1');
    let changed = 0;
    open.forEach((v, i) => {
      if (v === shut[i]) return;
      changed++;
      const eyes = [EYE, SHINE];
      expect(eyes.includes(v) || eyes.includes(shut[i]!), `${key} (${i % ADULT_ART_SIZE}, ${Math.floor(i / ADULT_ART_SIZE)})`).toBe(true);
    });
    expect(changed, key).toBeGreaterThan(0);
  });
});

describe('hats', () => {
  type Cells = { size: number; pixels: [number, number][][] }; // per HATS cell, its opaque [x, y]s
  const HAT_SHEETS = [['sprites/hats.png', 16], ['sprites/hats-adult.png', 24]] as const;
  const cells = (path: string, size: number): Cells => {
    const png = readPng(path);
    return {
      size,
      pixels: HATS.map((_, c) => {
        const out: [number, number][] = [];
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (png.data[(y * png.width + c * size + x) * 4 + 3] !== 0) out.push([x, y]);
        return out;
      }),
    };
  };
  const STAGES: readonly Stage[] = ['baby', 'adult'];
  const SIZE: Record<Stage, number> = { baby: BABY_ART_SIZE, adult: ADULT_ART_SIZE };
  const petFrames = (key: string, stage: Stage): Uint8Array[] => {
    const png = readPng(stage === 'baby' ? `sprites/${key}.png` : `sprites/${key}-adult.png`);
    return FRAME_ORDER.map((_, i) => frameIndices(png, i, SIZE[stage]));
  };
  /** Opaque hat pixels of `hatId` placed in frame art px (flipped when `flip`), as drawHat places them. */
  const placed = (hatId: number, key: string, stage: Stage, frame: FrameKey, flip: boolean): [number, number][] => {
    const hat = getHat(hatId)!;
    const [ax, ay] = hatAnchor(key, stage, frame, hat.spot)!;
    const c = HAT_CELL[stage];
    const F = SIZE[stage];
    const sheet = cells(stage === 'baby' ? 'sprites/hats.png' : 'sprites/hats-adult.png', c);
    const left = (flip ? F - ax : ax) - c / 2;
    return sheet.pixels[HATS.indexOf(hat)]!.map(([x, y]) => [left + (flip ? c - 1 - x : x), ay + 1 - c + y]);
  };
  const rowsOf = (px: Uint8Array, F: number, role: number): number[] => {
    const rows: number[] = [];
    px.forEach((v, i) => { if (v === role) rows.push(Math.floor(i / F)); });
    return rows;
  };

  it('hats.png is 16×HATS.length by 16 and hats-adult.png 24×HATS.length by 24, in fixed hat colours only', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { HAT_COLORS } = (await import(/* @vite-ignore */ script)) as { HAT_COLORS: Record<number, number> };
    expect(HAT_COLORS).toEqual({ 1: 0, 2: 5, 3: 7, 4: 9, 5: 2, 6: 13, 7: 14, 8: 3 });
    const allowed = new Set(Object.values(HAT_COLORS).map((i) => PALETTE[i]!.slice(1)));
    for (const [path, size] of HAT_SHEETS) {
      const png = readPng(path);
      expect([path, png.width, png.height]).toEqual([path, size * HATS.length, size]);
      for (let i = 0; i < png.width * png.height; i++) {
        if (png.data[i * 4 + 3] === 0) continue;
        const hex = Array.from(png.data.subarray(i * 4, i * 4 + 3), (v) => v.toString(16).padStart(2, '0')).join('');
        const where = `${path}: #${hex} at ${i % png.width},${Math.floor(i / png.width)}`;
        expect(png.data[i * 4 + 3], where).toBe(255);
        expect(allowed.has(hex), where).toBe(true);
      }
    }
  });

  it('expedition.png has 7 cells in EXPEDITION_ICONS order, old-orchard last, in fixed expedition colours', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(SPECIAL.expedition).toEqual({ frames: [...EXPEDITION_ICONS], size: 32 });
    expect(EXPEDITION_ICONS[EXPEDITION_ICONS.length - 1]).toBe('old-orchard');
    const png = readPng('sprites/expedition.png');
    expect([png.width, png.height]).toEqual([32 * 7, 32]);
    // The cell is drawn in the same eight colours as the others: leaf, sprout, lavender, teal, cream, gold, dusk and plum.
    const allowed = new Set([0, 11, 12, 13, 9, 2, 7, 14].map((i) => PALETTE[i]!.slice(1)));
    const seen = new Set<string>();
    for (let y = 0; y < 32; y++) for (let x = 6 * 32; x < 7 * 32; x++) {
      const i = (y * png.width + x) * 4;
      if (png.data[i + 3] === 0) continue;
      expect(png.data[i + 3]).toBe(255);
      const hex = Array.from(png.data.subarray(i, i + 3), (v) => v.toString(16).padStart(2, '0')).join('');
      expect(allowed.has(hex), hex).toBe(true);
      seen.add(hex);
    }
    // Plum outline, leaf and gold fruit at least.
    for (const c of [0, 11, 7]) expect(seen.has(PALETTE[c]!.slice(1))).toBe(true);
  });

  it('the pipeline writes the hat frames in HATS order', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(SPECIAL.hats).toEqual({ frames: HATS.map((h) => h.key), size: 16 });
    expect(SPECIAL['hats-adult']).toEqual({ frames: HATS.map((h) => h.key), size: 24 });
  });

  it('every hat cell, at both sizes, has an opaque pixel in its bottom row and is centred within 1 px', () => {
    for (const [path, size] of HAT_SHEETS) {
      cells(path, size).pixels.forEach((px, c) => {
        const at = `${path} ${HATS[c]!.key}`;
        expect(px.length, at).toBeGreaterThan(0);
        expect(px.some(([, y]) => y === size - 1), `${at} bottom row`).toBe(true);
        const xs = px.map(([x]) => x);
        const mid = (Math.min(...xs) + Math.max(...xs) + 1) / 2;
        expect(Math.abs(mid - size / 2), `${at} centre ${mid}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it('HAT_ANCHORS has exactly one entry per species key, with baby and adult head and neck idle points', () => {
    expect(Object.keys(HAT_ANCHORS).sort()).toEqual(SPECIES.map((s) => s.key).sort());
    for (const [key, a] of Object.entries(HAT_ANCHORS)) {
      for (const stage of STAGES) {
        for (const spot of ['head', 'neck'] as const) {
          const idle = a[stage][spot].idle;
          expect(idle, `${key} ${stage} ${spot}`).toHaveLength(2);
          for (const v of idle) expect(Number.isInteger(v) && v >= 0 && v <= SIZE[stage], `${key} ${stage} ${spot}`).toBe(true);
        }
      }
    }
  });

  it.each(SPECIES.map((s) => s.key))('%s: every anchor lands on an opaque pet pixel in every frame, both stages, both spots', (key) => {
    // x is a column boundary: the pixel on either side of it is the anchor pixel.
    for (const stage of STAGES) {
      const F = SIZE[stage];
      const frames = petFrames(key, stage);
      FRAME_ORDER.forEach((frame, fi) => {
        for (const spot of ['head', 'neck'] as const) {
          const [x, y] = hatAnchor(key, stage, frame, spot)!;
          const px = frames[fi]!;
          const on = (col: number) => col >= 0 && col < F && px[y * F + col] !== 0;
          expect(on(x - 1) || on(x), `${key} ${stage} ${frame} ${spot} at (${x}, ${y})`).toBe(true);
        }
      });
    }
  });

  it.each(SPECIES.map((s) => s.key))('%s: head hats end above the first eye row, neck items start below the last eye row', (key) => {
    for (const stage of STAGES) {
      const F = SIZE[stage];
      const frames = petFrames(key, stage);
      FRAME_ORDER.forEach((frame, fi) => {
        const eyes = rowsOf(frames[fi]!, F, EYE);
        if (eyes.length === 0) return; // eyes shut: nothing to cover
        for (const hat of HATS) {
          for (const flip of [false, true]) {
            const ys = placed(hat.id, key, stage, frame, flip).map(([, y]) => y);
            const at = `${key} ${stage} ${frame} ${hat.key}${flip ? ' flipped' : ''}`;
            if (hat.spot === 'head') expect(Math.max(...ys), at).toBeLessThan(Math.min(...eyes));
            else expect(Math.min(...ys), at).toBeGreaterThan(Math.max(...eyes));
          }
        }
      });
    }
  });

  it.each(SPECIES.map((s) => s.key))('%s: no hat rises more than 2 art px above the frame or reaches 4 art px past its sides', (key) => {
    const rise = HAT_RISE * 2, sideMax = HAT_SIDE * 2; // layout px → art px (ART_SCALE 2)
    for (const stage of STAGES) {
      const F = SIZE[stage];
      for (const frame of FRAME_ORDER) {
        for (const hat of HATS) {
          for (const flip of [false, true]) {
            const px = placed(hat.id, key, stage, frame, flip);
            const at = `${key} ${stage} ${frame} ${hat.key}${flip ? ' flipped' : ''}`;
            expect(Math.min(...px.map(([, y]) => y)), at).toBeGreaterThanOrEqual(-rise);
            expect(Math.min(...px.map(([x]) => x)), at).toBeGreaterThanOrEqual(-sideMax);
            expect(Math.max(...px.map(([x]) => x)), at).toBeLessThan(F + sideMax);
          }
        }
      }
    }
  });

  it.each(SPECIES.map((s) => s.key))('%s: festival hats 13-20 stay inside the frame columns in every frame, stage and flip', (key) => {
    const festival = HATS.filter((h) => h.id >= 13 && h.id <= 20);
    expect(festival.map((h) => h.id)).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    for (const stage of STAGES) {
      const F = SIZE[stage];
      for (const frame of FRAME_ORDER) {
        for (const hat of festival) {
          for (const flip of [false, true]) {
            const xs = placed(hat.id, key, stage, frame, flip).map(([x]) => x);
            const at = `${key} ${stage} ${frame} ${hat.key}${flip ? ' flipped' : ''}`;
            expect(xs.length, at).toBeGreaterThan(0);
            expect(Math.min(...xs), at).toBeGreaterThanOrEqual(0);
            expect(Math.max(...xs), at).toBeLessThan(F);
          }
        }
      }
    }
  });

  it.each(SPECIES.map((s) => s.key))('%s: seasonal hats 21-22 stay inside the frame columns in every frame, stage and flip', (key) => {
    const seasonal = HATS.filter((h) => h.id >= 21 && h.id <= 22);
    expect(seasonal.map((h) => h.id)).toEqual([21, 22]);
    for (const stage of STAGES) {
      const F = SIZE[stage];
      for (const frame of FRAME_ORDER) {
        for (const hat of seasonal) {
          for (const flip of [false, true]) {
            const xs = placed(hat.id, key, stage, frame, flip).map(([x]) => x);
            const at = `${key} ${stage} ${frame} ${hat.key}${flip ? ' flipped' : ''}`;
            expect(xs.length, at).toBeGreaterThan(0);
            expect(Math.min(...xs), at).toBeGreaterThanOrEqual(0);
            expect(Math.max(...xs), at).toBeLessThan(F);
          }
        }
      }
    }
  });

  it('seasonal head hats are at most 12 px wide at baby size and 18 at adult, and 8 and 11 rows tall', () => {
    for (const [path, size, maxW, maxH] of [['sprites/hats.png', 16, 12, 8], ['sprites/hats-adult.png', 24, 18, 11]] as const) {
      const sheet = cells(path, size);
      for (const id of [21, 22]) {
        const px = sheet.pixels[id - 1]!;
        const xs = px.map(([x]) => x), ys = px.map(([, y]) => y);
        expect(Math.max(...xs) - Math.min(...xs) + 1, `${path} ${id} width`).toBeLessThanOrEqual(maxW);
        expect(Math.max(...ys) - Math.min(...ys) + 1, `${path} ${id} rows`).toBeLessThanOrEqual(maxH);
      }
    }
  });
});
