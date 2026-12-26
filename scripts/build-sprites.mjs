// Builds the app icons from the text grid art/sprites/icon.txt.
//
// Grid format: blocks start with `# frame: <key>`, followed by one line per pixel row. `.` is transparent; `1`-`8` are
// palette roles. icon.txt is painted with the red fox colours on cream and scaled nearest-neighbour.
//
// The game itself has no sprite sheet: since soft art phase 3 everything in it is drawn in code (src/render/soft/). The
// old grids (the pets, eggs, hats, overlays, spar icons, expedition icons, game sprites and arena props) are kept in
// art/old/ for the dev gallery's old-beside-new view only, and built into nothing.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { PALETTE } from '../src/data/palette.ts';

const ART = new URL('../art/sprites/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);

export const SPECIAL = {
  icon: { frames: ['icon'], size: 32 },
};

// Red fox (species.ts fox form 1) palette indices, in ROLE_ORDER.
const ICON_COLORS = [0, 4, 2, 5, 1, 2, 3, 7];
const ICON_BG = 2; // cream

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Parses a grid file in `dir` into frames of rows, checking frame keys, order and sizes. */
function parseGrid(dir, name, expectedFrames, size) {
  const url = new URL(`${name}.txt`, dir);
  const file = url.pathname.replace(/.*\/art\/sprites\//, ''); // icon.txt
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

/** Writes the app icons. Runs only when this file is executed, so tests can import the frame lists. */
function main() {
  // the icon is the only grid here: every other grid belongs in art/old/, which builds nothing
  const names = readdirSync(ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4));
  const stray = names.filter((name) => !(name in SPECIAL));
  if (stray.length) throw new Error(`art/sprites/: nothing is built from ${stray.map((n) => `${n}.txt`).join(', ')}`);

  const [icon] = parseGrid(ART, 'icon', SPECIAL.icon.frames, SPECIAL.icon.size);
  write(ICONS, 'icon-192.png', iconPng(icon, 192, 5));
  write(ICONS, 'icon-512.png', iconPng(icon, 512, 15));
  // Maskable: the art (9 × 32 = 288 px square, diagonal 407 px) stays inside the 80% safe circle (410 px).
  write(ICONS, 'icon-maskable-512.png', iconPng(icon, 512, 9));
  write(ICONS, 'apple-touch-icon.png', iconPng(icon, 180, 5));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
