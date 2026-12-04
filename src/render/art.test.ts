// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SNACK_FACES, SPECIES } from '../data';
import { ADULT_FRAME_ORDER, ADULT_SIZE, EGG_FRAME_ORDER, FRAME_ORDER, indexFromRgba } from './sprites';
import { GAME_SPRITES, faceSprite } from './gameArt';
import { ADULT_ART, ART_PENDING, EGG_ART } from './petRenderer';

const root = new URL('../../public/', import.meta.url);

// Species in ART_PENDING (petRenderer) would have no sheets yet, so the sheet tests skip them. It is empty now.
const WITH_ART = SPECIES.filter((s) => !ART_PENDING.has(s.key));

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

/** Role indices of frame `f` (size × size, 16 by default) cut out of a horizontal sheet. */
function frameIndices(png: PNG, f: number, size = 16): Uint8Array {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const start = (y * png.width + f * size) * 4;
    rgba.set(png.data.subarray(start, start + size * 4), y * size * 4);
  }
  return indexFromRgba(rgba, size, size);
}

describe('pet sprite sheets', () => {
  it('every species has a 96×16 sheet', () => {
    for (const s of WITH_ART) {
      const png = readPng(`sprites/${s.key}.png`);
      expect([s.key, png.width, png.height]).toEqual([s.key, 16 * FRAME_ORDER.length, 16]);
    }
  });

  it('the egg sheet is 48×16', () => {
    const png = readPng('sprites/egg.png');
    expect([png.width, png.height]).toEqual([48, 16]);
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

  it.each(EGG_ART)('each hybrid egg sheet is 48×16, outlined in every frame, and not the shared egg: %s', (key) => {
    const png = readPng(`sprites/${key}-egg.png`);
    expect([png.width, png.height]).toEqual([16 * EGG_FRAME_ORDER.length, 16]);
    expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height)).not.toThrow();
    const shared = readPng('sprites/egg.png');
    EGG_FRAME_ORDER.forEach((f, i) => {
      const px = frameIndices(png, i);
      expect(px.includes(1), `${key} ${f} has an outline`).toBe(true);
      expect(Array.from(px), `${key} ${f}`).not.toEqual(Array.from(frameIndices(shared, i)));
    });
  });

  it('every pixel is a role key colour or transparent', () => {
    for (const key of [...WITH_ART.map((s) => s.key), 'egg']) {
      const png = readPng(`sprites/${key}.png`);
      expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height), key).not.toThrow();
    }
  });

  it('pattern pixels land on non-transparent idle0 pixels', () => {
    for (const s of WITH_ART) {
      const idle0 = frameIndices(readPng(`sprites/${s.key}.png`), FRAME_ORDER.indexOf('idle0'));
      for (const p of s.patterns) {
        if (p.key !== 'none') expect(p.pixels.length, `${s.key}/${p.key}`).toBeGreaterThan(0);
        for (const [x, y] of p.pixels) {
          expect(idle0[y * 16 + x], `${s.key}/${p.key} at (${x}, ${y})`).not.toBe(0);
        }
      }
    }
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
  it('the overlay sheet is 32×8 and drawn in palette colours', () => {
    const png = readPng('sprites/overlays.png');
    expect([png.width, png.height]).toEqual([32, 8]);
    expectPaletteOnly(png, 'overlays');
  });

  it.each([
    ['sprites/spar.png', 8, 8], // pounce, guard, trick, flinch, hit, crit, ribbon, shield
    ['sprites/arena.png', 16, 6], // thunder, the-dark, water, loud-noises, bugs, ghosts
    ['sprites/expedition.png', 16, 6], // mossy-woods, crystal-caves, cloud-peaks, sunken-shore, note, signpost
    ['sprites/games.png', 16, GAME_SPRITES.length], // berry, fish, honey, beetle, cake, puff, pebble, star, log, rock, card, heart, note, visitor, mole, bee, hole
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
    for (let y = 0; y < 16; y++) rows.push(png.data.subarray((y * png.width + c * 16) * 4, (y * png.width + c * 16 + 16) * 4).join(','));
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
  const frame = (key: string, f: string) => frameIndices(adult(key), ADULT_FRAME_ORDER.indexOf(f as never), ADULT_SIZE);

  it('the pipeline writes the frames in ADULT_FRAME_ORDER', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { ADULT_FRAMES } = (await import(/* @vite-ignore */ script)) as { ADULT_FRAMES: string[] };
    expect(ADULT_FRAMES).toEqual([...ADULT_FRAME_ORDER]);
  });

  it('the renderer fetches exactly the finished adult sheets (ADULT_ART)', () => {
    expect([...ADULT_ART].sort()).toEqual([...ADULT_DONE].sort());
  });

  it.each(ADULT_DONE)('each finished adult sheet is 216×24 and uses only role key colours: %s', (key) => {
    const png = adult(key);
    expect([png.width, png.height]).toEqual([ADULT_SIZE * ADULT_FRAME_ORDER.length, ADULT_SIZE]);
    expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height)).not.toThrow();
  });

  it.each(ADULT_DONE)("adult frames are non-empty and idle0 differs from the baby's idle0 scaled: %s", (key) => {
    for (const f of FRAME_ORDER) expect(frame(key, f).some((v) => v !== 0), `${key} ${f}`).toBe(true);
    const baby = frameIndices(readPng(`sprites/${key}.png`), 0);
    const scaled = new Uint8Array(ADULT_SIZE * ADULT_SIZE);
    for (let y = 0; y < ADULT_SIZE; y++) {
      for (let x = 0; x < ADULT_SIZE; x++) scaled[y * ADULT_SIZE + x] = baby[Math.floor(y / 1.5) * 16 + Math.floor(x / 1.5)]!;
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
        if (v !== 0) expect(idle0[i], `${key} pattern${n} at (${i % ADULT_SIZE}, ${Math.floor(i / ADULT_SIZE)})`).not.toBe(0);
      });
    }
  });

  it.each(ADULT_DONE)('no mask covers an outline pixel of idle0: %s', (key) => {
    const idle0 = frame(key, 'idle0');
    for (const n of [1, 2, 3]) {
      frame(key, `pattern${n}`).forEach((v, i) => {
        if (v !== 0) expect(idle0[i], `${key} pattern${n} at (${i % ADULT_SIZE}, ${Math.floor(i / ADULT_SIZE)})`).not.toBe(OUTLINE);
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
        if (v !== 0) expect(pixels[i], `${key} socks on ${f} at (${i % ADULT_SIZE}, ${Math.floor(i / ADULT_SIZE)})`).not.toBe(OUTLINE);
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
      expect(eyes.includes(v) || eyes.includes(shut[i]!), `${key} (${i % ADULT_SIZE}, ${Math.floor(i / ADULT_SIZE)})`).toBe(true);
    });
    expect(changed, key).toBeGreaterThan(0);
  });
});
