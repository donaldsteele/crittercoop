// Builds the app icons, public/icons/*.png: `npm run icons`. The icons are build outputs, committed to the repo.
//
// Each icon is the red fox (adult, idle0, its first form, no pattern) drawn by the game's own drawSoftPet, at the icon's
// full size, laid over a flat ground with its soft edge and its shadow. The script starts vite on a free port, opens a
// blank page there and imports the game's drawing code into it, so the fox is the game's real fox; it draws the fox on
// a clear canvas, lays it over the ground here, and writes the icon as an indexed PNG.
//
// Where the fox sits: centred on the smallest circle that holds it, not on its box (which the tail stretches to the
// right), so the head and body sit in the middle. In the regular icons (192, 512 and Apple's 180) it reaches the middle
// 80% square; in the maskable 512 it fills the maskable safe zone, the circle of radius 40% of the icon about its
// centre, which every launcher's mask leaves whole. Every pixel of its picture that is drawn at all (DRAWN_ALPHA) is
// inside.
//
// The ground is cream deepened a little toward butter (both from PALETTE), so the fox's cream chest, paws and tail tip
// stand out from it. A cream-to-butter gradient looked best, but it costs about 3.5 KB more for the four.
//
// Size: the icons are in the offline download (the service worker stores them), and soft shading is dear in a PNG:
// the four in full colour would be about 54 KB (and 172 KB as truecolour). So each is quantised to the ground and
// FOX_COLOURS colours for the fox (k-means, weighted a little toward the rare colours, so the eyes' shine and the inner
// ears keep theirs), with no dithering, after an edge-preserving smoothing that takes out the 1-3 level noise of the
// canvas's own gradient dithering. A pixel none of whose four neighbours shares its colour takes theirs. What is left
// is faint banding in the fur's and the chest's shading, at 1:1 on the 512s.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

if (typeof zlib.crc32 !== 'function') {
  throw new Error(`scripts/build-icons.mjs needs zlib.crc32, which Node has from 20.15 and 22.2; this is Node ${process.version}.`);
}

/** The icons: file, size in px, and whether it is the maskable one. */
const ICONS = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
];
/** The share of the icon the fox may fill: the middle 80% (a square, or for the maskable one the safe circle). */
const SAFE = 0.8;
/** A pixel of the fox's picture at least this opaque is drawn (the fox, its soft edge or its shadow): it is kept inside. */
const DRAWN_ALPHA = 8;
/** How far the ground is from PALETTE's cream toward its butter. */
const GROUND_DEPTH = 0.35;
/** How many colours the fox (with its soft edge and shadow) is drawn in, besides the ground's. */
const FOX_COLOURS = 21;
/** How much a colour's pixel count weighs in choosing the fox's colours (1: by count; less favours the rare ones). */
const WEIGHT = 0.75;
/**
 * The smoothing before the colours are chosen: each fox pixel becomes the mean of the pixels within SMOOTH_RADIUS px of
 * it whose colour is within SMOOTH_LEVELS of its own (summed over the channels), so outlines stay sharp.
 */
const SMOOTH_RADIUS = 2;
const SMOOTH_LEVELS = 10;

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** PALETTE's cream and butter, from the game's own data in the page. */
async function creamAndButter(page) {
  return page.evaluate(async () => {
    const { PALETTE } = await import('/src/data/index.ts');
    return [PALETTE[2], PALETTE[8]];
  });
}

/**
 * Draws the fox in the page: the square box `box` at (x, y) on a clear `size` × `size` canvas, with the game's own
 * drawSoftPet. Its RGBA pixels, unpremultiplied.
 */
async function drawFox(page, size, box, x, y) {
  const b64 = await page.evaluate(async ({ size, box, x, y }) => {
    const [{ drawSoftPet }, { petTones }, { SPECIES }] = await Promise.all([
      import('/src/render/soft/softPetDraw.ts'),
      import('/src/render/soft/softPet.ts'),
      import('/src/data/index.ts'),
    ]);
    const fox = SPECIES.find((s) => s.key === 'fox');
    const form = fox.forms[0]; // red
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const paint = { stage: 'adult', frame: 'idle0', tones: petTones(form), pattern: 0 };
    if (!drawSoftPet(ctx, 'fox', paint, form.id, x, y, box, false, 1)) throw new Error('no soft fox');
    const d = ctx.getImageData(0, 0, size, size).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return btoa(s);
  }, { size, box, x, y });
  return Buffer.from(b64, 'base64');
}

/** The smallest circle holding every point ([x, y]): Welzl's algorithm, the points taken in a fixed shuffled order. */
function enclosingCircle(points) {
  const pts = points.slice();
  let seed = 1;
  for (let i = pts.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  const two = (a, b) => ({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, r: Math.hypot(a[0] - b[0], a[1] - b[1]) / 2 });
  const three = (a, b, c) => {
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
    const d = 2 * (bx * cy - by * cx);
    if (Math.abs(d) < 1e-12) return undefined;
    const ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
    return { x: ux + a[0], y: uy + a[1], r: Math.hypot(ux, uy) };
  };
  const holds = (c, p) => c !== undefined && Math.hypot(p[0] - c.x, p[1] - c.y) <= c.r + 1e-7;
  let c;
  for (let i = 0; i < pts.length; i++) {
    if (holds(c, pts[i])) continue;
    c = { x: pts[i][0], y: pts[i][1], r: 0 };
    for (let j = 0; j < i; j++) {
      if (holds(c, pts[j])) continue;
      c = two(pts[i], pts[j]);
      for (let k = 0; k < j; k++) if (!holds(c, pts[k])) c = three(pts[i], pts[j], pts[k]) ?? c;
    }
  }
  return c;
}

/**
 * The fox's drawn pixels (alpha at least DRAWN_ALPHA) on a `size` canvas: their bounding box (x0, y0, x1, y1) and the
 * smallest circle holding them whole (cx, cy, r), from the corners of the pixels on their edge.
 */
function extent(rgba, size) {
  const drawn = (x, y) => x >= 0 && y >= 0 && x < size && y < size && rgba[(y * size + x) * 4 + 3] >= DRAWN_ALPHA;
  let x0 = size, y0 = size, x1 = -1, y1 = -1;
  const corners = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!drawn(x, y)) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
      if (drawn(x - 1, y) && drawn(x + 1, y) && drawn(x, y - 1) && drawn(x, y + 1)) continue;
      corners.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
    }
  }
  const c = enclosingCircle(corners);
  return { x0, y0, x1, y1, cx: c.x, cy: c.y, r: c.r };
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * `k` colours for the colours in `counts` (rgb key → pixels), by k-means, each colour weighted by its count to the power
 * WEIGHT, seeded deterministically from the commonest colour and then the furthest.
 */
function kmeans(counts, k) {
  const colours = [...counts.entries()].map(([key, n]) => [key >> 16, (key >> 8) & 255, key & 255, n ** WEIGHT]);
  if (colours.length <= k) return colours.map(([r, g, b]) => [r, g, b]);
  colours.sort((a, b) => b[3] - a[3] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const centres = [colours[0].slice(0, 3)];
  const near = colours.map((c) => d2(c, centres[0]));
  while (centres.length < k) {
    let far = 0;
    for (let i = 1; i < colours.length; i++) if (near[i] * colours[i][3] > near[far] * colours[far][3]) far = i;
    centres.push(colours[far].slice(0, 3));
    colours.forEach((c, i) => { near[i] = Math.min(near[i], d2(c, centres.at(-1))); });
  }
  const owner = new Int32Array(colours.length);
  for (let round = 0; round < 24; round++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    colours.forEach((c, ci) => {
      let j = owner[ci], best = d2(c, centres[j]);
      for (let i = 0; i < centres.length; i++) {
        const d = d2(c, centres[i]);
        if (d < best) { best = d; j = i; }
      }
      owner[ci] = j;
      const s = sum[j];
      s[0] += c[0] * c[3]; s[1] += c[1] * c[3]; s[2] += c[2] * c[3]; s[3] += c[3];
    });
    sum.forEach((s, i) => { if (s[3]) centres[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return centres.map((c) => c.map(Math.round));
}

/**
 * The icon: the fox's picture laid over the flat ground, then quantised: the ground, and FOX_COLOURS colours for the
 * fox's pixels (with its soft edge and shadow), which may use the ground's too. The palette (rgb triples, the ground
 * first) and one palette index per pixel.
 */
function iconPixels(fox, size, ground) {
  const drawn = (i) => fox[i * 4 + 3] >= DRAWN_ALPHA;
  const laid = new Uint8Array(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    const a = fox[i * 4 + 3] / 255;
    for (let ch = 0; ch < 3; ch++) laid[i * 3 + ch] = Math.round(fox[i * 4 + ch] * a + ground[ch] * (1 - a));
  }
  // smoothed: each drawn pixel the mean of the pixels near it in nearly its colour, so the outlines stay sharp
  const rgb = laid.slice();
  const counts = new Map();
  const keyAt = (c, i) => (c[i * 3] << 16) | (c[i * 3 + 1] << 8) | c[i * 3 + 2];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!drawn(i)) continue;
      const sum = [0, 0, 0];
      let n = 0;
      for (let yy = Math.max(0, y - SMOOTH_RADIUS); yy <= Math.min(size - 1, y + SMOOTH_RADIUS); yy++) {
        for (let xx = Math.max(0, x - SMOOTH_RADIUS); xx <= Math.min(size - 1, x + SMOOTH_RADIUS); xx++) {
          const j = (yy * size + xx) * 3;
          if (Math.abs(laid[j] - laid[i * 3]) + Math.abs(laid[j + 1] - laid[i * 3 + 1]) + Math.abs(laid[j + 2] - laid[i * 3 + 2]) > SMOOTH_LEVELS) continue;
          for (let ch = 0; ch < 3; ch++) sum[ch] += laid[j + ch];
          n++;
        }
      }
      for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] = Math.round(sum[ch] / n);
      counts.set(keyAt(rgb, i), (counts.get(keyAt(rgb, i)) ?? 0) + 1);
    }
  }
  const palette = [ground, ...kmeans(counts, FOX_COLOURS)];
  const index = new Uint8Array(size * size);
  const nearest = new Map();
  for (let i = 0; i < size * size; i++) {
    if (!drawn(i)) continue; // the ground, 0
    let best = nearest.get(keyAt(rgb, i));
    if (best === undefined) {
      const c = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
      best = 0;
      for (let j = 1; j < palette.length; j++) if (d2(c, palette[j]) < d2(c, palette[best])) best = j;
      nearest.set(keyAt(rgb, i), best);
    }
    index[i] = best;
  }
  // a lone pixel (none of its four neighbours its colour) takes its neighbours' commonest colour: specks cost bytes
  const kept = index.slice();
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const around = [index[i - 1], index[i + 1], index[i - size], index[i + size]];
      if (around.includes(index[i])) continue;
      const tally = new Map();
      for (const v of around) tally.set(v, (tally.get(v) ?? 0) + 1);
      kept[i] = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    }
  }
  return { palette, index: kept };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** One row filtered with PNG filter `f` (0 none, 1 Sub, 2 Up, 3 Average, 4 Paeth), `prev` the row above (raw). */
function filtered(f, row, prev) {
  const out = Buffer.alloc(row.length);
  for (let x = 0; x < row.length; x++) {
    const a = x > 0 ? row[x - 1] : 0, b = prev ? prev[x] : 0, c = prev && x > 0 ? prev[x - 1] : 0;
    out[x] = (row[x] - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c))) & 255;
  }
  return out;
}

/** An opaque indexed PNG (4 bits a pixel for 16 colours or fewer, else 8): the smallest of a few filter and deflate choices. */
function indexedPng(size, palette, index) {
  const depth = palette.length <= 16 ? 4 : 8;
  const per = 8 / depth, rowBytes = Math.ceil(size / per);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([depth, 3, 0, 0, 0], 8);
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(rowBytes);
    for (let x = 0; x < size; x++) row[Math.floor(x / per)] |= index[y * size + x] << (8 - depth - (x % per) * depth);
    rows.push(row);
  }
  // every row with one filter, for each filter; and each row with the filter that leaves the smallest values
  const each = rows.map((row, y) => [0, 1, 2, 3, 4].map((f) => filtered(f, row, y ? rows[y - 1] : undefined)));
  const plans = [0, 1, 2, 3, 4].map((f) => each.map(() => f));
  plans.push(each.map((fs) => {
    const cost = fs.map((r) => r.reduce((s, v) => s + (v < 128 ? v : 256 - v), 0));
    return cost.indexOf(Math.min(...cost));
  }));
  let best;
  for (const plan of plans) {
    const raw = Buffer.concat(plan.flatMap((f, y) => [Buffer.from([f]), each[y][f]]));
    for (const strategy of [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_FILTERED, zlib.constants.Z_RLE]) {
      const idat = zlib.deflateSync(raw, { level: 9, memLevel: 9, strategy });
      if (!best || idat.length < best.length) best = idat;
    }
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', best), chunk('IEND', Buffer.alloc(0))]);
}

const freePort = () => new Promise((resolve, reject) => {
  const s = netServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

/** Draws and writes every icon into the folder `out` (a file URL; public/icons/ by default). */
async function buildIcons(out = new URL('../public/icons/', import.meta.url)) {
  const port = await freePort();
  const server = await createServer({ server: { port, strictPort: true, host: '127.0.0.1' }, logLevel: 'error', clearScreen: false });
  await server.listen();
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    // a blank page on vite's origin, to import the game's modules into
    await page.route(`${base}/icons.html`, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>icons</title>' }));
    await page.goto(`${base}/icons.html`);
    const [cream, butter] = (await creamAndButter(page)).map(hexRgb);
    const ground = cream.map((c, i) => Math.round(c + (butter[i] - c) * GROUND_DEPTH));
    // the fox measured once, in a box of REF px with room round it, as shares of its box
    const REF = 400, at = REF / 2;
    const m = extent(await drawFox(page, 2 * REF, REF, at, at), 2 * REF);
    const fox = { x0: (m.x0 - at) / REF, y0: (m.y0 - at) / REF, x1: (m.x1 - at) / REF, y1: (m.y1 - at) / REF, cx: (m.cx - at) / REF, cy: (m.cy - at) / REF, r: m.r / REF };
    mkdirSync(out, { recursive: true });
    for (const { file, size, maskable } of ICONS) {
      // Centred on its smallest enclosing circle, not its box (which the tail stretches to the right), so the head and
      // body sit in the middle. The maskable fox fills the safe circle; the others reach the middle 80% square. A pixel
      // short, so that rounding cannot push it over.
      const reach = maskable ? fox.r : Math.max(fox.cx - fox.x0, fox.x1 - fox.cx, fox.cy - fox.y0, fox.y1 - fox.cy);
      const box = ((SAFE / 2) * size - 1) / reach;
      const drawn = await drawFox(page, size, box, size / 2 - fox.cx * box, size / 2 - fox.cy * box);
      const { palette, index } = iconPixels(drawn, size, ground);
      const png = indexedPng(size, palette, index);
      writeFileSync(new URL(file, out), png);
      console.log(`wrote ${file}: ${size} px, fox box ${box.toFixed(1)} px, ${palette.length} colours, ${png.length} bytes`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

// `node scripts/build-icons.mjs [folder]`: into public/icons/, or another folder (to look before writing over them)
await buildIcons(process.argv[2] ? pathToFileURL(`${resolve(process.argv[2])}/`) : undefined);
