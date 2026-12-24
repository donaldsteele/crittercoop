// Dev tool for drawing hats (not run in CI). Plain node; reads the grids, the built hat sheets and HAT_ANCHORS.
//
//   node scripts/hat-preview.mjs --suggest        print a starting HAT_ANCHORS literal, measured from the pet grids
//   node scripts/hat-preview.mjs <hat-key> <out>  one row per species: baby then adult idle0, eat, sleep, happy, sad
//   node scripts/hat-preview.mjs all <out>        every hat on every species, baby and adult, at idle0
//   options: --flip (mirror every pet and hat), --species=fox,owl (only these rows)
//
// Run `npm run sprites` first: hats are read from public/sprites/hats.png and hats-adult.png. Pets are drawn from
// art/sprites/<key>.txt and art/sprites/adult/<key>.txt in neutral colours. Write <out> outside the repo.
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { PALETTE } from '../src/data/palette.ts';
import { SPECIES } from '../src/data/species.ts';
import { HATS } from '../src/data/hats.ts';

const ART = new URL('../art/sprites/', import.meta.url);
const SPRITES = new URL('../public/sprites/', import.meta.url);
const FRAMES = ['idle0', 'eat', 'sleep', 'happy', 'sad'];
const F = { baby: 32, adult: 48 };
const CELL = { baby: 16, adult: 24 };
const EYE = '5';
const ZOOM = 2;
const PAD = 6; // art px around each frame, so a hat above or beside it shows

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// outline plum, main sand, light cream, accent dusk, eye plum, the rest lavender
const PET_RGB = { 1: 0, 2: 3, 3: 2, 4: 14, 5: 0, 6: 13, 7: 13, 8: 13 };
const BG = hexRgb(PALETTE[10]); // mint
const CELL_BG = hexRgb('#ffffff');

/** Frames of a pet grid: { key: rows[] }. */
function grid(file) {
  const frames = {};
  let cur = null;
  for (const raw of readFileSync(new URL(file, ART), 'utf8').split('\n')) {
    const line = raw.trimEnd();
    const h = /^# frame: (\S+)$/.exec(line);
    if (h) { cur = frames[h[1]] = []; continue; }
    if (line === '' || line.startsWith('#') || !cur) continue;
    cur.push(line);
  }
  return frames;
}
const petGrid = (key, stage) => grid(stage === 'baby' ? `${key}.txt` : `adult/${key}.txt`);

/** Measured anchors for one frame: head = centre of the eyes, on the first opaque row there; neck = 3 under the eyes. */
function measure(rows, idle) {
  const eyes = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === EYE) eyes.push([x, y]); }));
  const topRow = rows.findIndex((r) => /[1-8]/.test(r));
  let x;
  let lastEye;
  if (eyes.length) {
    const xs = eyes.map(([ex]) => ex);
    x = Math.round((Math.min(...xs) + Math.max(...xs) + 1) / 2);
    lastEye = Math.max(...eyes.map(([, ey]) => ey));
  } else {
    x = idle.x;
    lastEye = idle.lastEye + (topRow - idle.topRow);
  }
  const col = (c) => rows.findIndex((r) => r[c] !== undefined && r[c] !== '.');
  const headY = col(x) >= 0 ? col(x) : col(x - 1);
  return { x, topRow, lastEye, head: [x, headY], neck: [x, lastEye + 3] };
}

function suggest() {
  const out = ['export const HAT_ANCHORS = {'];
  for (const s of SPECIES) {
    out.push(`  '${s.key}': {`);
    for (const stage of ['baby', 'adult']) {
      const g = petGrid(s.key, stage);
      const idle = measure(g.idle0, null);
      const per = Object.fromEntries(FRAMES.map((f) => [f, f === 'idle0' ? idle : measure(g[f], idle)]));
      const spot = (name) => {
        const parts = [`idle: [${per.idle0[name]}]`];
        for (const f of FRAMES.slice(1)) {
          const p = per[f][name];
          if (p.join() !== per.idle0[name].join()) parts.push(`${f}: [${p}]`);
        }
        return `{ ${parts.join(', ')} }`;
      };
      out.push(`    ${stage}: { head: ${spot('head')}, neck: ${spot('neck')} },`);
    }
    out.push('  },');
  }
  out.push('};');
  console.log(out.join('\n'));
}

/** HAT_ANCHORS is read from the TS file (it has only type imports). */
const { HAT_ANCHORS } = await import('../src/data/hatAnchors.ts').catch(() => ({ HAT_ANCHORS: {} }));
const anchorOf = (key, stage, frame, spot) => {
  const a = HAT_ANCHORS[key]?.[stage]?.[spot];
  if (!a) return undefined;
  const f = frame === 'idle0' || frame === 'idle1' ? 'idle' : frame;
  return a[f] ?? a.idle;
};

/** Hat cells per stage as [x, y, rgb][] (read from the built sheets). */
function hatCells(stage) {
  const png = PNG.sync.read(readFileSync(new URL(stage === 'baby' ? 'hats.png' : 'hats-adult.png', SPRITES)));
  const c = CELL[stage];
  return HATS.map((_, i) => {
    const px = [];
    for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) {
      const o = (y * png.width + i * c + x) * 4;
      if (png.data[o + 3]) px.push([x, y, [png.data[o], png.data[o + 1], png.data[o + 2]]]);
    }
    return px;
  });
}
const HAT_PX = { baby: null, adult: null };
const hatPx = (stage) => (HAT_PX[stage] ??= hatCells(stage));

function makePng(w, h) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) png.data.set([...BG, 255], i * 4);
  return png;
}
function dot(png, x, y, rgb) {
  for (let dy = 0; dy < ZOOM; dy++) for (let dx = 0; dx < ZOOM; dx++) {
    const px = x * ZOOM + dx, py = y * ZOOM + dy;
    if (px >= 0 && py >= 0 && px < png.width && py < png.height) png.data.set([...rgb, 255], (py * png.width + px) * 4);
  }
}

/** Draws one pet frame wearing `hat` (or none) with its frame's top-left at art px (ox, oy) of the png. */
function drawCell(png, ox, oy, key, stage, frame, hat, flip = false) {
  const size = F[stage];
  for (let y = -PAD; y < size + PAD; y++) for (let x = -PAD; x < size + PAD; x++) dot(png, ox + x, oy + y, CELL_BG);
  const rows = petGrid(key, stage)[frame];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== '.') dot(png, ox + (flip ? size - 1 - x : x), oy + y, hexRgb(PALETTE[PET_RGB[ch]]));
  }));
  if (!hat) return;
  const a = anchorOf(key, stage, frame, hat.spot);
  if (!a) return;
  const c = CELL[stage];
  const ax = flip ? size - a[0] : a[0];
  const left = ax - c / 2, top = a[1] + 1 - c;
  for (const [x, y, rgb] of hatPx(stage)[HATS.indexOf(hat)]) dot(png, ox + left + (flip ? c - 1 - x : x), oy + top + y, rgb);
}

function preview(hatKey, out) {
  const only = process.argv.find((a) => a.startsWith('--species='))?.slice(10).split(',');
  const species = only ? SPECIES.filter((s) => only.includes(s.key)) : SPECIES;
  const bw = F.baby + 2 * PAD, aw = F.adult + 2 * PAD, rowH = aw;
  if (hatKey === 'all') {
    const w = HATS.length * (bw + aw), h = species.length * rowH;
    const png = makePng(w * ZOOM, h * ZOOM);
    species.forEach((s, r) => HATS.forEach((hat, i) => {
      const x0 = i * (bw + aw);
      drawCell(png, x0 + PAD, r * rowH + PAD + (F.adult - F.baby), s.key, 'baby', 'idle0', hat);
      drawCell(png, x0 + bw + PAD, r * rowH + PAD, s.key, 'adult', 'idle0', hat);
    }));
    writeFileSync(out, PNG.sync.write(png));
  } else {
    const hat = HATS.find((h) => h.key === hatKey);
    if (!hat) throw new Error(`unknown hat ${hatKey}; one of: all, ${HATS.map((h) => h.key).join(', ')}`);
    const flip = process.argv.includes('--flip');
    const w = FRAMES.length * (bw + aw), h = species.length * rowH;
    const png = makePng(w * ZOOM, h * ZOOM);
    species.forEach((s, r) => FRAMES.forEach((f, i) => {
      drawCell(png, i * bw + PAD, r * rowH + PAD + (F.adult - F.baby), s.key, 'baby', f, hat, flip);
      drawCell(png, FRAMES.length * bw + i * aw + PAD, r * rowH + PAD, s.key, 'adult', f, hat, flip);
    }));
    writeFileSync(out, PNG.sync.write(png));
  }
  console.log(`wrote ${out}`);
}

const [arg, out] = process.argv.slice(2);
if (arg === '--suggest') suggest();
else if (arg && out) preview(arg, out);
else console.log('usage: node scripts/hat-preview.mjs --suggest | <hat-key|all> <out.png> [--flip] [--species=a,b]');
