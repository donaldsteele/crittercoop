import { PALETTE, ROLE_ORDER } from '../data';
import type { FormDef, PatternDef } from '../data';
import type { IndexedSprite } from './sprites';

/** Index 0 is transparent (null); then ROLE_ORDER mapped through the form's palette colours. */
export function colorsFor(form: FormDef): (string | null)[] {
  return [null, ...ROLE_ORDER.map((role) => PALETTE[form.colors[role]]!)];
}

/** Paints one frame to a new offscreen canvas, then the pattern's pixels over opaque pixels only. */
export function paintFrame(sprite: IndexedSprite, frame: number, form: FormDef, pattern: PatternDef): HTMLCanvasElement {
  const { w, h } = sprite;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const colors = colorsFor(form);
  const px = sprite.frames[frame]!;
  for (let i = 0; i < w * h; i++) {
    const c = colors[px[i]!];
    if (!c) continue;
    ctx.fillStyle = c;
    ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
  }
  ctx.fillStyle = colors[ROLE_ORDER.indexOf('pattern') + 1]!;
  for (const [x, y] of pattern.pixels) {
    if (x < 0 || y < 0 || x >= w || y >= h || px[y * w + x] === 0) continue;
    ctx.fillRect(x, y, 1, 1);
  }
  return canvas;
}

/** Paints one frame to a new offscreen canvas with every opaque pixel in one colour. */
export function paintSilhouette(sprite: IndexedSprite, frame: number, color: string): HTMLCanvasElement {
  const { w, h } = sprite;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const px = sprite.frames[frame]!;
  ctx.fillStyle = color;
  for (let i = 0; i < w * h; i++) {
    if (px[i] !== 0) ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
  }
  return canvas;
}

/**
 * Paints one frame to a new offscreen canvas with a colour per role index (index 0, transparent, is never painted):
 * for art whose roles are not all PALETTE colours, such as the keeper's skin.
 */
export function paintColors(sprite: IndexedSprite, frame: number, colors: readonly (string | null)[]): HTMLCanvasElement {
  const { w, h } = sprite;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const px = sprite.frames[frame]!;
  for (let i = 0; i < w * h; i++) {
    const c = px[i] ? colors[px[i]!] : null;
    if (!c) continue;
    ctx.fillStyle = c;
    ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
  }
  return canvas;
}
