// Builds the sprite PNGs and app icons from the text grids in art/sprites/.
//
// Grid format: blocks start with `# frame: <key>`, followed by one line per pixel row.
// `.` is transparent; `1`-`8` are the roles in ROLE_ORDER (1 outline, 2 main, 3 light,
// 4 accent, 5 eye, 6 shine, 7 pattern, 8 extra).
//
// - Pet sheets (every grid not listed in SPECIAL): 32×32 frames, the six pet frames then pattern1..pattern3, one
//   mask per pattern (only "." and "7"), like the adult sheets. They and egg.txt are written in role key colours; the
//   app recolours them per form at runtime and turns each mask into that pattern's pixels.
// - overlays.txt, spar.txt, arena.txt, expedition.txt, games.txt, decor.txt, hats.txt and hats-adult.txt are written in fixed
//   palette colours (OVERLAY_COLORS, SPAR_COLORS, ARENA_COLORS, EXPEDITION_COLORS, GAME_COLORS, DECOR_COLORS, HAT_COLORS), because
//   the app draws them straight from the PNG without recolouring.
// - decor.txt (24×24 cells, one per DECOR key in id order, read from src/data/decor.ts) is also fixed-colour (DECOR_COLORS):
//   the yard's decorations, each sitting at the bottom centre of its cell.
// - hats.txt (16×16 cells, over baby art) and hats-adult.txt (24×24, over adult art) hold one frame per HATS key, in
//   id order (read from src/data/hats.ts). Each hat sits at the bottom centre of its cell.
// - art/sprites/adult/<key>.txt holds a species' adult sheet: 48×48 frames, the six pet frames then
//   pattern1..pattern3, one mask per pattern (only "." and "7"). Written to public/sprites/<key>-adult.png
//   in role key colours; the app turns each mask into that pattern's pixels.
// - art/sprites/eggs/<key>.txt holds a hybrid's own egg: the egg.txt frames (egg0, egg1, crack), 32×32.
//   Written to public/sprites/<key>-egg.png in role key colours and recoloured like egg.png.
// - tiles.txt (32×32, one per yard tile, TILE_ART order in src/render/worldArt.ts), keeper.txt (48×48: down0-2, up0-2,
//   side0-2) and keeper-hair.txt (48×48: <style>-down, -up, -side per KEEPER_HAIRSTYLES key, read from src/data/keeper.ts)
//   are written in role key colours like egg.png: the app recolours tiles per season (the path and pond in fixed tables)
//   and the keeper per look.
// - world.txt (64×64, one per world thing, THING_ART order) is fixed-colour (WORLD_COLORS): the yard's house (two
//   cells), tree, bush, nest and noticeboard, then (v0.20.0) the garden bed's four states, the bare bush, cooking pot,
//   toy box, bobber and ball, then (v0.21.0) the fruit tree with and without fruit, the festival stall (two tiles
//   wide, one 64 px cell), the decor spot's pebble ring and the alert mark. tiles.txt gains the gate (v0.21.0).
// - icon.txt is painted with the red fox colours on cream and scaled nearest-neighbour.
//
// If a PNG is later edited by hand in a pixel editor, delete its .txt so there is one source.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { PALETTE } from '../src/data/palette.ts';
import { ROLE_KEY_RGB, ROLE_ORDER } from '../src/data/roles.ts';
import { HATS } from '../src/data/hats.ts';
import { DECOR } from '../src/data/decor.ts';
import { KEEPER_HAIRSTYLES } from '../src/data/keeper.ts';

const ART = new URL('../art/sprites/', import.meta.url);
const ADULT_ART = new URL('adult/', ART);
const EGG_ART = new URL('eggs/', ART);
const SPRITES = new URL('../public/sprites/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);

export const PET_FRAMES = ['idle0', 'idle1', 'eat', 'sleep', 'happy', 'sad']; // FrameKey order (src/render/sprites.ts)
export const ADULT_FRAMES = [...PET_FRAMES, 'pattern1', 'pattern2', 'pattern3']; // ADULT_FRAME_ORDER (src/render/sprites.ts)
export const BABY_FRAMES = ADULT_FRAMES; // baby sheets carry the same pattern masks (SHEET_FRAME_ORDER)
const BABY_SIZE = 32; // BABY_ART_SIZE (src/render/sprites.ts)
const ADULT_SIZE = 48; // ADULT_ART_SIZE
export const SPECIAL = {
  egg: { frames: ['egg0', 'egg1', 'crack'], size: 32 }, // EggFrameKey order
  overlays: { frames: ['heart', 'zzz', 'sparkle', 'note'], size: 16 }, // order in src/render/overlays.ts
  spar: { frames: ['pounce', 'guard', 'trick', 'flinch', 'hit', 'crit', 'ribbon', 'shield'], size: 16 }, // SparIcon order (src/render/sparArt.ts)
  arena: { frames: ['thunder', 'the-dark', 'water', 'loud-noises', 'bugs', 'ghosts'], size: 32 }, // ArenaProp order
  expedition: { frames: ['mossy-woods', 'crystal-caves', 'cloud-peaks', 'sunken-shore', 'note', 'signpost', 'old-orchard'], size: 32 }, // ExpeditionIcon order (src/render/expeditionArt.ts)
  games: { frames: ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee', 'hole', 'bush', 'berryGreen', 'bobber', 'tuft', 'mushroom', 'thorn', 'stirPot', 'stirArrow'], size: 32 }, // GameSprite order (src/render/gameArt.ts)
  hats: { frames: HATS.map((h) => h.key), size: 16 }, // HATS order (src/data/hats.ts): drawn over 32 px baby art
  'hats-adult': { frames: HATS.map((h) => h.key), size: 24 }, // the same hats, drawn over 48 px adult art
  decor: { frames: DECOR.map((d) => d.key), size: 24 }, // DECOR order (src/data/decor.ts): the yard's decorations
  tiles: { frames: ['grass', 'tuft', 'flowers', 'path', 'bank', 'bank-edge', 'fence-h', 'fence-v', 'water', 'water-edge', 'gate'], size: 32 }, // TILE_ART order (src/render/worldArt.ts)
  world: { frames: ['house-l', 'house-r', 'tree', 'bush', 'nest', 'board', 'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'bush-bare', 'pot', 'toybox', 'bobber', 'ball', 'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert'], size: 64 }, // THING_ART order
  keeper: { frames: ['down0', 'down1', 'down2', 'up0', 'up1', 'up2', 'side0', 'side1', 'side2'], size: 48 }, // body frames (src/render/keeperArt.ts)
  'keeper-hair': { frames: KEEPER_HAIRSTYLES.flatMap((h) => [`${h.key}-down`, `${h.key}-up`, `${h.key}-side`]), size: 48 }, // KEEPER_HAIRSTYLES order
  icon: { frames: ['icon'], size: 32 },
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
// Decor: yard pieces in the games' food and leaf colours, with dusk for stone and wood.
export const DECOR_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 11 /* leaf */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 4 /* orange */, 8: 14 /* dusk */ };
// Hats: drawn as they are on every pet, so a hat looks the same whatever it sits on.
export const HAT_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 9 /* teal */, 5: 2 /* cream */, 6: 13 /* lavender */, 7: 14 /* dusk */, 8: 3 /* sand */ };
// World things: the yard's house, tree, bush, nest and noticeboard in leaf, sand, dusk, cream, rose and orange.
export const WORLD_COLORS = { 1: 0 /* plum */, 2: 11 /* leaf */, 3: 12 /* sprout */, 4: 3 /* sand */, 5: 14 /* dusk */, 6: 2 /* cream */, 7: 5 /* rose */, 8: 4 /* orange */ };
// Red fox (species.ts fox form 1) palette indices, in ROLE_ORDER.
const ICON_COLORS = [0, 4, 2, 5, 1, 2, 3, 7];
const ICON_BG = 2; // cream

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Parses a grid file in `dir` into frames of rows, checking frame keys, order and sizes. */
function parseGrid(dir, name, expectedFrames, size) {
  const url = new URL(`${name}.txt`, dir);
  const file = url.pathname.replace(/.*\/art\/sprites\//, ''); // fox.txt, adult/fox.txt or eggs/emberfox.txt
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
    if (frame.key.startsWith('pattern') && !/^[.7]+$/.test(line)) throw new Error(`${where}: mask frame ${frame.key} may hold only "." and 7`);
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

const roleKey = (ch) => ROLE_KEY_RGB[ROLE_ORDER[Number(ch) - 1]];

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
  const names = readdirSync(ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort();
  for (const name of names) {
    if (name in SPECIAL) continue;
    write(SPRITES, `${name}.png`, sheetPng(parseGrid(ART, name, BABY_FRAMES, BABY_SIZE), BABY_SIZE, roleKey));
  }
  const adults = existsSync(ADULT_ART) ? readdirSync(ADULT_ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort() : [];
  for (const name of adults) {
    write(SPRITES, `${name}-adult.png`, sheetPng(parseGrid(ADULT_ART, name, ADULT_FRAMES, ADULT_SIZE), ADULT_SIZE, roleKey));
  }
  write(SPRITES, 'egg.png', sheetPng(parseGrid(ART, 'egg', SPECIAL.egg.frames, SPECIAL.egg.size), SPECIAL.egg.size, roleKey));
  const eggs = existsSync(EGG_ART) ? readdirSync(EGG_ART).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort() : [];
  for (const name of eggs) {
    write(SPRITES, `${name}-egg.png`, sheetPng(parseGrid(EGG_ART, name, SPECIAL.egg.frames, SPECIAL.egg.size), SPECIAL.egg.size, roleKey));
  }
  fixedSheet('overlays', OVERLAY_COLORS);
  fixedSheet('spar', SPAR_COLORS);
  fixedSheet('arena', ARENA_COLORS);
  fixedSheet('expedition', EXPEDITION_COLORS);
  fixedSheet('games', GAME_COLORS);
  fixedSheet('decor', DECOR_COLORS);
  fixedSheet('hats', HAT_COLORS);
  fixedSheet('hats-adult', HAT_COLORS);
  fixedSheet('world', WORLD_COLORS);
  for (const name of ['tiles', 'keeper', 'keeper-hair']) {
    const { frames, size } = SPECIAL[name];
    write(SPRITES, `${name}.png`, sheetPng(parseGrid(ART, name, frames, size), size, roleKey));
  }

  const [icon] = parseGrid(ART, 'icon', SPECIAL.icon.frames, SPECIAL.icon.size);
  write(ICONS, 'icon-192.png', iconPng(icon, 192, 5));
  write(ICONS, 'icon-512.png', iconPng(icon, 512, 15));
  // Maskable: the art (9 × 32 = 288 px square, diagonal 407 px) stays inside the 80% safe circle (410 px).
  write(ICONS, 'icon-maskable-512.png', iconPng(icon, 512, 9));
  write(ICONS, 'apple-touch-icon.png', iconPng(icon, 180, 5));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
