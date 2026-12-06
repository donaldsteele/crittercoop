// v0.11.0 "Go anywhere" card, drawn with the game's own renderers. Open /marketing/v0.11.0/promo.html?size=wide|square on the dev server.
// The QR on the old phone is a real code for https://crittercoop.com, so scanning the graphic opens the game.
import QRCode from 'qrcode';
import type { Size, Stage } from '../../src/core/types';
import { drawPet, spriteSize } from '../../src/render/petRenderer';
import { drawGameSprite } from '../../src/render/gameArt';
import { drawBackdrop } from '../../src/ui/components/Scene';
import { cardSize, promoPet, setupCanvas, whenReady } from '../shared';

const size = cardSize();
const SCALE = 4; // CSS px per canvas px
const BASE = 2; // canvas px per art pixel

type Cast = [key: string, stage: Stage, form: number, pattern: number, size: Size, x: number, dy: number, sleeping: boolean];
const LAYOUT = {
  wide: {
    w: 300, h: 158, ground: 104, feet: 124,
    cast: [
      ['fox', 'baby', 1, 1, 'normal', 22, 0, true], ['owl', 'baby', 1, 1, 'normal', 48, 2, true], ['mossling', 'baby', 1, 0, 'normal', 76, -2, true],
      ['axolotl', 'baby', 1, 1, 'normal', 104, 1, true],
    ] as Cast[],
  },
  square: {
    w: 270, h: 270, ground: 160, feet: 196,
    cast: [
      ['fox', 'baby', 1, 1, 'normal', 18, 0, true], ['owl', 'baby', 1, 1, 'normal', 44, 2, true], ['mossling', 'baby', 1, 0, 'normal', 70, -2, true], ['axolotl', 'baby', 1, 1, 'normal', 96, 1, true],
    ] as Cast[],
  },
}[size];

function scene(): void {
  const { w, h, ground, feet } = LAYOUT;
  const ctx = setupCanvas(document.getElementById('scene') as HTMLCanvasElement, w, h, SCALE);
  drawBackdrop(ctx, w, h, ground, BASE, 0, true);
  for (const [key, stage, form, pattern, sz, x, dy, sleeping] of [...LAYOUT.cast].sort((a, b) => a[6] - b[6])) {
    const e = promoPet(key, stage, form, pattern, sz, x + 7, sleeping);
    drawPet(ctx, e, x, feet + dy - spriteSize(e.pet, BASE), BASE, 0, true);
  }
}

/** The new phone's screen: a tiny meadow with the moved pet, awake. */
function mini(): void {
  const ctx = setupCanvas(document.getElementById('mini') as HTMLCanvasElement, 40, 34, 4);
  drawBackdrop(ctx, 40, 34, 20, 1, 0, true);
  const e = promoPet('dragon', 'baby', 1, 1, 'normal', 11);
  drawPet(ctx, e, 12, 30 - spriteSize(e.pet, 1), 1, 0, true);
}

/** Pixel dots between the phones: the codes going across. */
function beam(): void {
  const ctx = setupCanvas(document.getElementById('beam') as HTMLCanvasElement, 14, 8, 4);
  ctx.fillStyle = '#e46a8c';
  for (const x of [0, 5, 10]) ctx.fillRect(x, 3, 3, 2);
  ctx.fillRect(11, 1, 1, 6); ctx.fillRect(12, 2, 1, 4); ctx.fillRect(13, 3, 1, 2);
}

async function qr(): Promise<void> {
  const c = document.getElementById('qr') as HTMLCanvasElement;
  await QRCode.toCanvas(c, 'https://crittercoop.com', { errorCorrectionLevel: 'M', margin: 2, scale: 6, color: { dark: '#2a1d2e', light: '#fff4e0' } });
  c.style.width = '150px'; c.style.height = '150px';
}

function icons(): void {
  for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas[data-icon]')) {
    const ctx = setupCanvas(c, 22, 22, 1);
    c.style.width = ''; c.style.height = '';
    if (c.dataset.icon === 'sitter') {
      const e = promoPet('fox', 'baby', 1, 1, 'normal', 29, true);
      drawPet(ctx, e, 3, 19 - spriteSize(e.pet, 1), 1, 0, true);
    } else drawGameSprite(ctx, 'card', 3, 3, 1);
  }
}

await whenReady(async () => { scene(); mini(); beam(); icons(); await qr(); });
