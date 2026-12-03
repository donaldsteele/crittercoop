// Builds the sprite PNGs and app icons from the text grids in art/sprites/.
//
// Grid format: blocks start with `# frame: <key>`, followed by one line per pixel row.
// `.` is transparent; `1`-`8` are the roles in ROLE_ORDER (1 outline, 2 main, 3 light,
// 4 accent, 5 eye, 6 shine, 7 pattern, 8 extra).
//
// - Pet sheets (every grid not listed in SPECIAL) and egg.txt are written in role key
//   colours; the app recolours them per form at runtime.
// - overlays.txt, spar.txt, arena.txt, expedition.txt and games.txt are written in fixed palette colours
//   (OVERLAY_COLORS, SPAR_COLORS, ARENA_COLORS, EXPEDITION_COLORS, GAME_COLORS), because the app draws them straight
//   from the PNG without recolouring.
// - icon.txt is painted with the red fox colours on cream and scaled nearest-neighbour.
//
// If a PNG is later edited by hand in a pixel editor, delete its .txt so there is one source.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { PALETTE } from '../src/data/palette.ts';
import { ROLE_KEY_RGB, ROLE_ORDER } from '../src/data/roles.ts';

const ART = new URL('../art/sprites/', import.meta.url);
const SPRITES = new URL('../public/sprites/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);

const PET_FRAMES = ['idle0', 'idle1', 'eat', 'sleep', 'happy', 'sad']; // FrameKey order (src/render/sprites.ts)
const SPECIAL = {
  egg: { frames: ['egg0', 'egg1', 'crack'], size: 16 }, // EggFrameKey order
  overlays: { frames: ['heart', 'zzz', 'sparkle', 'note'], size: 8 }, // order in src/render/overlays.ts
  spar: { frames: ['pounce', 'guard', 'trick', 'flinch', 'hit', 'crit', 'ribbon', 'shield'], size: 8 }, // SparIcon order (src/render/sparArt.ts)
  arena: { frames: ['thunder', 'the-dark', 'water', 'loud-noises', 'bugs', 'ghosts'], size: 16 }, // ArenaProp order
  expedition: { frames: ['mossy-woods', 'crystal-caves', 'cloud-peaks', 'sunken-shore', 'note', 'signpost'], size: 16 }, // ExpeditionIcon order (src/render/expeditionArt.ts)
  games: { frames: ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart'], size: 16 }, // GameSprite order (src/render/gameArt.ts)
  icon: { frames: ['icon'], size: 16 },
};

// Palette index per role char for overlays (drawn as-is, never recoloured).
const OVERLAY_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 6 /* pink */, 4: 7 /* gold */, 5: 8 /* butter */, 6: 2 /* cream */, 7: 13 /* lavender */, 8: 9 /* teal */ };
// Spar icons share the overlay colours. Arena props need greys and water instead.
const SPAR_COLORS = OVERLAY_COLORS;
const ARENA_COLORS = { 1: 0 /* plum */, 2: 14 /* dusk */, 3: 15 /* frost */, 4: 7 /* gold */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 13 /* lavender */, 8: 4 /* orange */ };
// Expedition icons: place scenery in greens, lavender and teal.
const EXPEDITION_COLORS = { 1: 0 /* plum */, 2: 11 /* leaf */, 3: 12 /* sprout */, 4: 13 /* lavender */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 7 /* gold */, 8: 14 /* dusk */ };
// Game sprites: snacks, obstacles and the card back in food colours, with dusk for stone.
const GAME_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 11 /* leaf */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 4 /* orange */, 8: 14 /* dusk */ };
// Red fox (species.ts fox form 1) palette indices, in ROLE_ORDER.
const ICON_COLORS = [0, 4, 2, 5, 1, 2, 3, 7];
const ICON_BG = 2; // cream

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Parses a grid file into { key: rows[] }, checking frame keys, order and sizes. */
function parseGrid(name, expectedFrames, size) {
  const text = readFileSync(new URL(`${name}.txt`, ART), 'utf8');
  const frames = [];
  for (const [n, raw] of text.split('\n').entries()) {
    const line = raw.trimEnd();
    const where = `${name}.txt:${n + 1}`;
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
    throw new Error(`${name}.txt: frames are [${keys}], expected [${expectedFrames}]`);
  }
  for (const f of frames) {
    if (f.rows.length !== size) throw new Error(`${name}.txt: frame ${f.key} has ${f.rows.length} rows, expected ${size}`);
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

const roleKey = (ch) => ROLE_KEY_RGB[ROLE_ORDER[Number(ch) - 1]];

/** Square icon of `size` px: the 16×16 art scaled by `scale` (nearest-neighbour), centred on cream. */
function iconPng(rows, size, scale) {
  const png = new PNG({ width: size, height: size });
  const bg = hexRgb(PALETTE[ICON_BG]);
  for (let i = 0; i < size * size; i++) png.data.set([...bg, 255], i * 4);
  const off = Math.floor((size - 16 * scale) / 2);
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

const names = readdirSync(ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort();
for (const name of names) {
  if (name in SPECIAL) continue;
  write(SPRITES, `${name}.png`, sheetPng(parseGrid(name, PET_FRAMES, 16), 16, roleKey));
}
write(SPRITES, 'egg.png', sheetPng(parseGrid('egg', SPECIAL.egg.frames, 16), 16, roleKey));
/** A fixed-colour sheet: role chars map to palette indices through `colors`. */
const fixedSheet = (name, colors) => {
  const { frames, size } = SPECIAL[name];
  write(SPRITES, `${name}.png`, sheetPng(parseGrid(name, frames, size), size, (ch) => hexRgb(PALETTE[colors[ch]])));
};
fixedSheet('overlays', OVERLAY_COLORS);
fixedSheet('spar', SPAR_COLORS);
fixedSheet('arena', ARENA_COLORS);
fixedSheet('expedition', EXPEDITION_COLORS);
fixedSheet('games', GAME_COLORS);

const [icon] = parseGrid('icon', SPECIAL.icon.frames, 16);
write(ICONS, 'icon-192.png', iconPng(icon, 192, 11));
write(ICONS, 'icon-512.png', iconPng(icon, 512, 30));
// Maskable: the art (18 × 16 = 288 px square, diagonal 407 px) stays inside the 80% safe circle (410 px).
write(ICONS, 'icon-maskable-512.png', iconPng(icon, 512, 18));
write(ICONS, 'apple-touch-icon.png', iconPng(icon, 180, 10));
