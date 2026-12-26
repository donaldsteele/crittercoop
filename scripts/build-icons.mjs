// Builds the app icons, public/icons/*.png: `npm run icons`. The icons are build outputs, committed to the repo.
//
// Each icon is the red fox (adult, idle0, form 1, no pattern) drawn by the game's own drawSoftPet on the cream ground
// (the manifest's background and theme colour). The script starts vite on a free port, opens a blank page there and
// imports the game's drawing code into it, so the fox is the game's real fox; it draws the fox on a clear canvas, lays
// it over the ground here, and writes the icon as an indexed PNG. The fox's drawn pixels are centred and kept inside
// the middle 80%: in the regular icons (192, 512 and Apple's 180) inside the middle 80% square, and in the maskable 512
// inside the maskable safe zone, the circle of radius 40% of the icon about its centre, which every launcher's mask
// leaves whole.
//
// Size: the icons are in the offline download (the service worker stores them), so they are made small (the four
// together were 7,611 bytes as pixel art; drawn soft at full size and full colour they would be about 33,000):
// - Each is quantised to 16 colours, so a pixel is 4 bits: the ground and FOX_COLOURS colours for the fox, found by
//   k-means (weighted toward the rare colours, so the eyes' shine, the inner ears and the blush keep theirs). No
//   dithering: its noise would cost more bytes than the bands it hides. A pixel none of whose four neighbours shares
//   its colour takes theirs.
// - The ground is one flat colour. A cream-to-butter gradient was the plan, but in the few colours left it shows as
//   bands, and drawn smooth (8 bits a pixel) it costs about 2 KB more, past the four icons' budget.
// - The fox's edge on the ground is crisp (a pixel at least half covered is fox, the rest ground), and so its soft
//   shadow on the ground goes: an edge blended over the ground, and the shadow, take more colours than there are.
// - The two 512 px icons are drawn at half size and each pixel doubled (`detail` 2), for less than half the bytes. A
//   phone shows them smaller (a launcher's maskable icon 108 dp across, a splash screen's about 128 dp), where a
//   doubled pixel is half a dp at most. The 192 and Apple's 180, shown pixel for pixel, are drawn at full size.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { constants, crc32, deflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

/** The icons: file, size in px, whether it is the maskable one, and icon px per drawn px. */
const ICONS = [
  { file: 'icon-192.png', size: 192, maskable: false, detail: 1 },
  { file: 'icon-512.png', size: 512, maskable: false, detail: 2 },
  { file: 'icon-maskable-512.png', size: 512, maskable: true, detail: 2 },
  { file: 'apple-touch-icon.png', size: 180, maskable: false, detail: 1 },
];

/** The ground: cream (the palette's 2). */
const GROUND = '#fff4e0';
/** How many colours the fox gets. With the ground, 16: 4 bits a pixel. */
const FOX_COLOURS = 15;
/** The share of the icon the fox's pixels may fill: the middle 80% (a square, or for the maskable one a circle). */
const SAFE = 0.8;
/** A drawn pixel at least this opaque is the fox's; a fainter one is ground. */
const EDGE_ALPHA = 128;

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * Draws the fox in the page: the square box `box` at (x, y) on a clear `size` × `size` canvas, with the game's own
 * drawSoftPet. Its RGBA pixels, unpremultiplied.
 */
async function drawFox(page, size, box, x, y) {
  return page.evaluate(async ({ size, box, x, y }) => {
    const [{ drawSoftPet }, { petTones }, { SPECIES }] = await Promise.all([
      import('/src/render/soft/softPetDraw.ts'),
      import('/src/render/soft/softPet.ts'),
      import('/src/data/index.ts'),
    ]);
    const fox = SPECIES.find((s) => s.key === 'fox');
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const paint = { stage: 'adult', frame: 'idle0', tones: petTones(fox.forms[0]), pattern: 0 };
    if (!drawSoftPet(ctx, 'fox', paint, 1, x, y, box, false, 1)) throw new Error('no soft fox');
    return Array.from(ctx.getImageData(0, 0, size, size).data);
  }, { size, box, x, y });
}

/** The fox's pixels (alpha at least EDGE_ALPHA): their bounding box, its centre, and their furthest corner from it. */
function extent(rgba, size) {
  let x0 = size, y0 = size, x1 = -1, y1 = -1;
  const fox = (i) => rgba[i * 4 + 3] >= EDGE_ALPHA;
  for (let i = 0; i < size * size; i++) {
    if (!fox(i)) continue;
    const x = i % size, y = Math.floor(i / size);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let r = 0;
  for (let i = 0; i < size * size; i++) {
    if (!fox(i)) continue;
    const x = i % size, y = Math.floor(i / size);
    r = Math.max(r, Math.hypot(Math.max(Math.abs(x - cx), Math.abs(x + 1 - cx)), Math.max(Math.abs(y - cy), Math.abs(y + 1 - cy))));
  }
  return { w: x1 - x0, h: y1 - y0, cx, cy, r };
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * `k` colours for the colours in `counts` (rgb key → pixels), by k-means, each colour weighted by the square root of
 * its count (a small feature's colour is not swamped by the fur's), seeded deterministically from the commonest colour
 * and then the furthest.
 */
function kmeans(counts, k) {
  const colours = [...counts.entries()].map(([key, n]) => [key >> 16, (key >> 8) & 255, key & 255, Math.sqrt(n)]);
  if (colours.length <= k) return colours.map(([r, g, b]) => [r, g, b]);
  colours.sort((a, b) => b[3] - a[3] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const centres = [colours[0].slice(0, 3)];
  const near = colours.map((c) => d2(c, centres[0]));
  while (centres.length < k) {
    let far = 0;
    for (let i = 1; i < colours.length; i++) if (near[i] * Math.sqrt(colours[i][3]) > near[far] * Math.sqrt(colours[far][3])) far = i;
    centres.push(colours[far].slice(0, 3));
    colours.forEach((c, i) => { near[i] = Math.min(near[i], d2(c, centres.at(-1))); });
  }
  for (let round = 0; round < 40; round++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (const c of colours) {
      let j = 0;
      for (let i = 1; i < centres.length; i++) if (d2(c, centres[i]) < d2(c, centres[j])) j = i;
      const s = sum[j];
      s[0] += c[0] * c[3]; s[1] += c[1] * c[3]; s[2] += c[2] * c[3]; s[3] += c[3];
    }
    sum.forEach((s, i) => { if (s[3]) centres[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return centres.map((c) => c.map(Math.round));
}

/** The drawn fox over the ground, quantised: the palette (rgb triples) and one palette index per pixel. */
function quantise(fox, size) {
  const palette = [hexRgb(GROUND)];
  const isFox = (i) => fox[i * 4 + 3] >= EDGE_ALPHA;
  const counts = new Map();
  for (let i = 0; i < size * size; i++) {
    if (!isFox(i)) continue;
    const key = (fox[i * 4] << 16) | (fox[i * 4 + 1] << 8) | fox[i * 4 + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const first = palette.length;
  palette.push(...kmeans(counts, FOX_COLOURS).filter((c) => d2(c, palette[0]) > 0));
  let index = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    if (!isFox(i)) continue; // the ground, 0
    const c = fox.slice(i * 4, i * 4 + 3);
    let best = first;
    for (let j = first + 1; j < palette.length; j++) if (d2(c, palette[j]) < d2(c, palette[best])) best = j;
    index[i] = best;
  }
  // a lone pixel (none of its four neighbours its colour) takes its neighbours' commonest colour
  const next = index.slice();
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const around = [index[i - 1], index[i + 1], index[i - size], index[i + size]];
      if (around.includes(index[i])) continue;
      const tally = new Map();
      for (const n of around) tally.set(n, (tally.get(n) ?? 0) + 1);
      next[i] = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    }
  }
  index = next;
  return { palette, index };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

/** An opaque indexed PNG (4 bits a pixel for 16 colours or fewer, else 8): the smallest of a few filter and deflate choices. */
function indexedPng(size, palette, index) {
  const depth = palette.length <= 16 ? 4 : 8;
  const per = 8 / depth, rowBytes = Math.ceil(size / per);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([depth, 3, 0, 0, 0], 8);
  const packed = Buffer.alloc(size * rowBytes);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) packed[y * rowBytes + Math.floor(x / per)] |= index[y * size + x] << (8 - depth - (x % per) * depth);
  }
  let best;
  // filters none, Sub and Up on every row
  for (const filter of [0, 1, 2]) {
    const raw = Buffer.alloc(size * (rowBytes + 1));
    for (let y = 0; y < size; y++) {
      raw[y * (rowBytes + 1)] = filter;
      for (let x = 0; x < rowBytes; x++) {
        const v = packed[y * rowBytes + x];
        const before = filter === 1 ? (x > 0 ? packed[y * rowBytes + x - 1] : 0) : filter === 2 ? (y > 0 ? packed[(y - 1) * rowBytes + x] : 0) : 0;
        raw[y * (rowBytes + 1) + 1 + x] = (v - before) & 255;
      }
    }
    for (const strategy of [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED, constants.Z_RLE]) {
      const idat = deflateSync(raw, { level: 9, memLevel: 9, strategy });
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
    // the fox measured once, in a box of REF px with room round it, as shares of its box
    const REF = 400, at = REF / 2;
    const m = extent(await drawFox(page, 2 * REF, REF, at, at), 2 * REF);
    const fox = { w: m.w / REF, h: m.h / REF, cx: (m.cx - at) / REF, cy: (m.cy - at) / REF, r: m.r / REF };
    mkdirSync(out, { recursive: true });
    for (const icon of ICONS) {
      const n = icon.size / icon.detail;
      // the box that fills the safe area, a pixel short so that rounding cannot push the fox over it
      const box = icon.maskable ? ((SAFE / 2) * n - 1) / fox.r : Math.min((SAFE * n - 2) / fox.w, (SAFE * n - 2) / fox.h);
      const drawn = await drawFox(page, n, box, n / 2 - fox.cx * box, n / 2 - fox.cy * box);
      const { palette, index } = quantise(drawn, n);
      const big = new Uint8Array(icon.size * icon.size);
      for (let y = 0; y < icon.size; y++) {
        for (let x = 0; x < icon.size; x++) big[y * icon.size + x] = index[Math.floor(y / icon.detail) * n + Math.floor(x / icon.detail)];
      }
      const png = indexedPng(icon.size, palette, big);
      writeFileSync(new URL(icon.file, out), png);
      console.log(`wrote ${icon.file}: ${icon.size} px (drawn at ${n}), fox box ${box.toFixed(1)} px, ${palette.length} colours, ${png.length} bytes`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

// `node scripts/build-icons.mjs [folder]`: into public/icons/, or another folder (to look before writing over them)
await buildIcons(process.argv[2] ? pathToFileURL(`${resolve(process.argv[2])}/`) : undefined);
