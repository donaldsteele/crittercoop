// Builds the sprite PNGs and app icons from the text grids in art/sprites/.
//
// Grid format: blocks start with `# frame: <key>`, followed by one line per pixel row. `.` is transparent; `1`-`8` are
// palette roles, mapped to fixed palette colours per sheet below.
//
// - arena.txt and games.txt are written in fixed palette colours (ARENA_COLORS, GAME_COLORS), because the app draws
//   them straight from the PNG without recolouring.
// - The walkable world (its ground, things and keeper) and the yard's decor have no sheet: since soft art phase 1 they
//   are drawn in code (src/render/soft/). Since soft art phase 2 the pets, their eggs and their hats are drawn in code
//   too, and since phase 3 the overlays, the spar icons and the expedition icons: their grids are kept in art/old/ for
//   the dev gallery's old-beside-new view only, and built into no sheet.
// - icon.txt is painted with the red fox colours on cream and scaled nearest-neighbour.
//
// If a PNG is later edited by hand in a pixel editor, delete its .txt so there is one source.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { PALETTE } from '../src/data/palette.ts';

const ART = new URL('../art/sprites/', import.meta.url);
const SPRITES = new URL('../public/sprites/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);

export const SPECIAL = {
  arena: { frames: ['thunder', 'the-dark', 'water', 'loud-noises', 'bugs', 'ghosts'], size: 32 }, // ArenaProp order
  games: { frames: ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee', 'hole', 'bush', 'berryGreen', 'bobber', 'tuft', 'mushroom', 'thorn', 'stirPot', 'stirArrow'], size: 32 }, // GameSprite order (src/render/gameArt.ts)
  icon: { frames: ['icon'], size: 32 },
};

// Palette index per role char for the arena props (drawn as-is, never recoloured): greys and water.
const ARENA_COLORS = { 1: 0 /* plum */, 2: 14 /* dusk */, 3: 15 /* frost */, 4: 7 /* gold */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 13 /* lavender */, 8: 4 /* orange */ };
// Game sprites: snacks, obstacles and the card back in food colours, with dusk for stone.
const GAME_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 11 /* leaf */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 4 /* orange */, 8: 14 /* dusk */ };
// Red fox (species.ts fox form 1) palette indices, in ROLE_ORDER.
const ICON_COLORS = [0, 4, 2, 5, 1, 2, 3, 7];
const ICON_BG = 2; // cream

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Parses a grid file in `dir` into frames of rows, checking frame keys, order and sizes. */
function parseGrid(dir, name, expectedFrames, size) {
  const url = new URL(`${name}.txt`, dir);
  const file = url.pathname.replace(/.*\/art\/sprites\//, ''); // games.txt
  const text = readFileSync(url, 'utf8');
  const frames = [];
  for (const [n, raw] of text.split('\n').entries()) {
    const line = raw.trimEnd();
    const where = `${file}:${n + 1}`;
    if (line === '') continue;
    const header = /^# frame: (\S+)$/.exec(line);
    if (header) { frames.push({ key: header[1], rows: [] }); continue; }
    if (line.startsWith('#')) continue;
    const frame = frames.at(-1);
    if (!frame) throw new Error(`${where}: pixel row before any "# frame:" header`);
    if (line.length !== size) throw new Error(`${where}: row is ${line.length} wide, expected ${size}`);
    if (!/^[.1-8]+$/.test(line)) throw new Error(`${where}: only "." and 1-8 are allowed`);
    frame.rows.push(line);
  }
  const keys = frames.map((f) => f.key);
  if (keys.join() !== expectedFrames.join()) {
    throw new Error(`${file}: frames are [${keys}], expected [${expectedFrames}]`);
  }
  for (const f of frames) {
    if (f.rows.length !== size) throw new Error(`${file}: frame ${f.key} has ${f.rows.length} rows, expected ${size}`);
  }
  return frames.map((f) => f.rows);
}

/** Lays frames out left to right; colorOf maps a role char ('1'..'8') to [r, g, b]. */
function sheetPng(frames, size, colorOf) {
  const png = new PNG({ width: size * frames.length, height: size });
  frames.forEach((rows, f) => rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const o = (y * png.width + f * size + x) * 4;
    png.data.set([...colorOf(ch), 255], o);
  })));
  return png;
}

function write(dir, file, png) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(file, dir), PNG.sync.write(png));
  console.log(`wrote ${new URL(file, dir).pathname.replace(/.*\/public\//, 'public/')}`);
}

/** Square icon of `size` px: the 32×32 art scaled by `scale` (nearest-neighbour), centred on cream. */
function iconPng(rows, size, scale) {
  const png = new PNG({ width: size, height: size });
  const bg = hexRgb(PALETTE[ICON_BG]);
  for (let i = 0; i < size * size; i++) png.data.set([...bg, 255], i * 4);
  const off = Math.floor((size - rows.length * scale) / 2);
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const rgb = hexRgb(PALETTE[ICON_COLORS[Number(ch) - 1]]);
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        png.data.set([...rgb, 255], ((off + y * scale + dy) * size + off + x * scale + dx) * 4);
      }
    }
  }));
  return png;
}

/** A fixed-colour sheet: role chars map to palette indices through `colors`. */
const fixedSheet = (name, colors) => {
  const { frames, size } = SPECIAL[name];
  write(SPRITES, `${name}.png`, sheetPng(parseGrid(ART, name, frames, size), size, (ch) => hexRgb(PALETTE[colors[ch]])));
};

/** Writes every sheet and icon. Runs only when this file is executed, so tests can import the frame lists. */
function main() {
  // every grid here is a sheet below or the icon: a pet, egg, hat, overlay, spar or expedition grid belongs in art/old/,
  // which builds nothing
  const names = readdirSync(ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4));
  const stray = names.filter((name) => !(name in SPECIAL));
  if (stray.length) throw new Error(`art/sprites/: no sheet is built from ${stray.map((n) => `${n}.txt`).join(', ')}`);
  fixedSheet('arena', ARENA_COLORS);
  fixedSheet('games', GAME_COLORS);

  const [icon] = parseGrid(ART, 'icon', SPECIAL.icon.frames, SPECIAL.icon.size);
  write(ICONS, 'icon-192.png', iconPng(icon, 192, 5));
  write(ICONS, 'icon-512.png', iconPng(icon, 512, 15));
  // Maskable: the art (9 × 32 = 288 px square, diagonal 407 px) stays inside the 80% safe circle (410 px).
  write(ICONS, 'icon-maskable-512.png', iconPng(icon, 512, 9));
  write(ICONS, 'apple-touch-icon.png', iconPng(icon, 180, 5));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
