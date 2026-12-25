import { ROLE_KEY_RGB, ROLE_ORDER } from '../data';

export type FrameKey = 'idle0' | 'idle1' | 'eat' | 'sleep' | 'happy' | 'sad'; // pet sheet order
export type EggFrameKey = 'egg0' | 'egg1' | 'crack'; // egg sheet order
export const FRAME_ORDER: readonly FrameKey[] = ['idle0', 'idle1', 'eat', 'sleep', 'happy', 'sad'];
export const EGG_FRAME_ORDER: readonly EggFrameKey[] = ['egg0', 'egg1', 'crack'];

/**
 * Art pixels per layout pixel. Every sprite sheet is drawn at twice the resolution of the layout it is placed in
 * (since v0.5.0): a baby is 16 layout px wide and drawn from a 32 px frame, an adult 24 from 48, an egg 16 from 32.
 * Sizes, positions and scales in the app stay in layout px; only drawImage's source rectangle uses art px.
 */
export const ART_SCALE = 2;
/** A baby in layout px, and its frame size in its sheet. */
export const BABY_SIZE = 16;
export const BABY_ART_SIZE = BABY_SIZE * ART_SCALE;
/** An adult in layout px, and its frame size: adult sheets are the six pet frames then one mask per pattern. */
export const ADULT_SIZE = 24;
export const ADULT_ART_SIZE = ADULT_SIZE * ART_SCALE;
/** An egg in layout px, and its frame size. */
export const EGG_SIZE = 16;
export const EGG_ART_SIZE = EGG_SIZE * ART_SCALE;
export type AdultMaskKey = 'pattern1' | 'pattern2' | 'pattern3';
export const ADULT_FRAME_ORDER: readonly (FrameKey | AdultMaskKey)[] = [...FRAME_ORDER, 'pattern1', 'pattern2', 'pattern3'];
/** Baby sheets carry the same pattern masks as adult sheets, in the same order. */
export const SHEET_FRAME_ORDER = ADULT_FRAME_ORDER;

/** Role index per pixel, 0 = transparent. */
export interface IndexedSprite { w: number; h: number; frames: Uint8Array[] }

const KEY_TO_INDEX = new Map<number, number>(
  ROLE_ORDER.map((role, i) => {
    const [r, g, b] = ROLE_KEY_RGB[role];
    return [(r << 16) | (g << 8) | b, i + 1] as [number, number];
  }),
);

export function indexFromRgba(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (rgba[o + 3] === 0) continue;
    const idx = KEY_TO_INDEX.get((rgba[o]! << 16) | (rgba[o + 1]! << 8) | rgba[o + 2]!);
    if (idx === undefined) {
      const hex = [rgba[o]!, rgba[o + 1]!, rgba[o + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('');
      throw new Error(`Unknown sprite colour #${hex} at (${i % w}, ${Math.floor(i / w)})`);
    }
    out[i] = idx;
  }
  return out;
}

/** Every non-transparent [x, y] of a frame, row by row: a mask frame becomes pattern pixels. */
export function maskPixels(sprite: IndexedSprite, frame: number): [number, number][] {
  const px = sprite.frames[frame];
  const out: [number, number][] = [];
  if (!px) return out;
  for (let y = 0; y < sprite.h; y++) for (let x = 0; x < sprite.w; x++) if (px[y * sprite.w + x] !== 0) out.push([x, y]);
  return out;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite sheet ${url}`));
    img.src = url;
  });
}

/** Loads a horizontal strip of frames and converts each frame to role indices. */
export async function loadSpriteSheet(url: string, frameW: number, frameH: number): Promise<IndexedSprite> {
  const img = await loadImage(url);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const count = Math.floor(img.width / frameW);
  const frames: Uint8Array[] = [];
  for (let f = 0; f < count; f++) {
    const data = ctx.getImageData(f * frameW, 0, frameW, frameH).data;
    frames.push(indexFromRgba(data, frameW, frameH));
  }
  return { w: frameW, h: frameH, frames };
}

/**
 * Like loadSpriteSheet, but never rejects: undefined when the sheet fails to load. Uses decode(), which settles on
 * load or error; where an image has no decode() (jsdom in tests) the sheet counts as failed.
 */
export async function decodeSpriteSheet(url: string, frameW: number, frameH: number): Promise<IndexedSprite | undefined> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const frames: Uint8Array[] = [];
    for (let f = 0; f < Math.floor(img.width / frameW); f++) frames.push(indexFromRgba(ctx.getImageData(f * frameW, 0, frameW, frameH).data, frameW, frameH));
    return { w: frameW, h: frameH, frames };
  } catch {
    return undefined;
  }
}
