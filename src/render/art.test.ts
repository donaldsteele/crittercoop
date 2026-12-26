// @vitest-environment node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SNACK_FACES } from '../data';
import { EXPEDITION_ICONS } from './expeditionArt';
import { GAME_SPRITES, faceSprite } from './gameArt';
import { ARENA_PROPS, SPAR_ICONS } from './sparArt';
import { OVERLAY_ICONS, TRIP_ICONS } from './soft/softIcons';

const root = new URL('../../public/', import.meta.url);

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

// Since soft art phase 2 the pets, their eggs and their hats are drawn in code (src/render/soft/), and since phase 3
// everything else: the overlays, the spar icons, the expedition icons, the game sprites and the arena props. Their
// sheets are gone, and their text grids are kept in art/old/ for the dev gallery's old-beside-new view only.
describe('sprite sheets', () => {
  it('there is no public/sprites: the game loads no sprite sheet', () => {
    expect(existsSync(new URL('sprites/', root))).toBe(false);
  });

  // Replaced (soft art phase 3, task 6): "the pipeline builds only the icon, and no other grid is left in art/sprites".
  // The icon was the last grid; it is drawn from the soft fox now (scripts/build-icons.mjs), and its grid is kept in
  // art/old/ with the others.
  it('the sprite pipeline is gone: no build script, no art/sprites, the icon grid in art/old; the icons have their own script', () => {
    expect(existsSync(new URL('../../scripts/build-sprites.mjs', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../../art/sprites/', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../../art/old/icon.txt', import.meta.url))).toBe(true);
    const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(scripts.sprites).toBeUndefined();
    expect(scripts.icons).toBe('node scripts/build-icons.mjs');
  });
});

describe('the pixel tools are gone', () => {
  /** Every file under `dir`. */
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
  // the game's own code: the dev gallery (dev builds only) keeps the old art beside the new, and tests are not shipped
  const game = walk(new URL('../', import.meta.url).pathname)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes(join('src', 'ui', 'dev')));

  it('no file under src/ outside src/ui/dev/ turns smoothing off or imports from art/', () => {
    expect(game.length).toBeGreaterThan(100);
    const read = (f: string): string => readFileSync(f, 'utf8');
    expect(game.filter((f) => /imageSmoothingEnabled\s*=\s*false/.test(read(f)))).toEqual([]);
    expect(game.filter((f) => /['"](\.\.\/)+art\//.test(read(f)))).toEqual([]);
  });
});

describe('app icons', () => {
  // Replaced (soft art phase 3, task 6): "%s is %i square, opaque and in palette colours", which pinned the pixel icon's
  // flat palette. The icon is the soft fox now (scripts/build-icons.mjs), in colours of its own.
  const GROUND = parseInt(PALETTE[2]!.slice(1), 16); // cream
  it.each([
    ['icons/icon-192.png', 192, false],
    ['icons/icon-512.png', 512, false],
    ['icons/icon-maskable-512.png', 512, true],
    ['icons/apple-touch-icon.png', 180, false],
  ])('%s is %i square and opaque: an orange fox on the cream ground, centred, inside the middle 80%', (path, size, maskable) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size, size]);
    const d = png.data;
    const rgb = (i: number): number => (d[i * 4]! << 16) | (d[i * 4 + 1]! << 8) | d[i * 4 + 2]!;
    let clear = 0;
    for (let i = 0; i < size * size; i++) if (d[i * 4 + 3] !== 255) clear++;
    expect(clear, 'pixels not opaque').toBe(0);
    for (const i of [0, size - 1, size * (size - 1), size * size - 1]) expect(rgb(i), 'a corner').toBe(GROUND);
    // the fox: every pixel that is not the ground
    let x0 = size, y0 = size, x1 = 0, y1 = 0;
    const counts = new Map<number, number>();
    for (let i = 0; i < size * size; i++) {
      if (rgb(i) === GROUND) continue;
      const x = i % size, y = Math.floor(i / size);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
      counts.set(rgb(i), (counts.get(rgb(i)) ?? 0) + 1);
    }
    // its commonest colour, the fur, is orange
    const fur = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const [r, g, b] = [fur >> 16, (fur >> 8) & 255, fur & 255];
    expect(r > g && g > b && r >= 200, `fur #${fur.toString(16)}`).toBe(true);
    // centred (to 1% of the icon, 2 px at least), and big enough to read
    const slack = Math.max(2, size / 100);
    expect(Math.abs((x0 + x1) / 2 - size / 2)).toBeLessThanOrEqual(slack);
    expect(Math.abs((y0 + y1) / 2 - size / 2)).toBeLessThanOrEqual(slack);
    expect(Math.max(x1 - x0, y1 - y0)).toBeGreaterThanOrEqual((maskable ? 0.5 : 0.7) * size);
    if (!maskable) {
      // inside the middle 80% square
      expect(Math.min(x0, y0)).toBeGreaterThanOrEqual(0.1 * size);
      expect(Math.max(x1, y1)).toBeLessThanOrEqual(0.9 * size);
      return;
    }
    // the maskable icon: every fox pixel whole inside the safe zone, the circle of radius 40% of the icon about its centre
    let far = 0;
    for (let i = 0; i < size * size; i++) {
      if (rgb(i) === GROUND) continue;
      const x = i % size, y = Math.floor(i / size);
      far = Math.max(far, Math.hypot(Math.max(Math.abs(x - size / 2), Math.abs(x + 1 - size / 2)), Math.max(Math.abs(y - size / 2), Math.abs(y + 1 - size / 2))));
    }
    expect(far).toBeLessThanOrEqual(0.4 * size);
  });
});

describe('game sprites', () => {
  // (since soft art phase 3 they are drawn in code: "--cells in theme.css equals GAME_SPRITES.length" and "the six face
  // cells are pairwise different" went with games.png; softGameArt.test.ts checks the six faces differ by outline)
  it('the first six GAME_SPRITES are the snack faces', () => {
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
    expect(() => faceSprite(6)).toThrow(RangeError);
  });

  it('no page rule still reads the games sheet', () => {
    const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/games\.png|--cells/);
  });
});

describe('the old icon grids (the dev gallery only)', () => {
  /** The frame keys of a grid file in art/old/, in file order. */
  const frames = (name: string): string[] =>
    [...readFileSync(new URL(`../../art/old/${name}.txt`, import.meta.url), 'utf8').matchAll(/^# frame: (\S+)$/gm)].map((m) => m[1]!);

  it('keep the old sheets\' cells in the order the soft icons are listed: the overlays, the spar icons, the trip icons with old-orchard last, the game sprites, the arena props', () => {
    expect(frames('overlays')).toEqual([...OVERLAY_ICONS]);
    expect(frames('spar')).toEqual([...SPAR_ICONS]);
    expect(frames('expedition')).toEqual([...EXPEDITION_ICONS]);
    expect(EXPEDITION_ICONS[EXPEDITION_ICONS.length - 1]).toBe('old-orchard');
    expect(TRIP_ICONS).toEqual(EXPEDITION_ICONS.map((k) => `trip:${k}`));
    // the game sprites' old cells, then the empty heart, which never had one
    expect([...frames('games'), 'heartEmpty']).toEqual([...GAME_SPRITES]);
    expect(frames('arena')).toEqual([...ARENA_PROPS]);
  });
});
