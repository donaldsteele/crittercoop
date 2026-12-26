import type { OverlayKey } from './habits';
import { ART_SCALE } from './sprites';

const ORDER: readonly OverlayKey[] = ['heart', 'zzz', 'sparkle', 'note']; // overlays.png: 64×16, 16×16 cells, each drawn 8 layout px square
let sheet: HTMLImageElement | null = null;

export function preloadOverlays(url = '/sprites/overlays.png'): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(); };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export function drawOverlay(ctx: CanvasRenderingContext2D, key: OverlayKey, x: number, y: number, scale: number): void {
  if (!sheet) return;
  const c = 8 * ART_SCALE;
  ctx.imageSmoothingEnabled = false; // pixel art stays crisp on a smooth canvas
  ctx.drawImage(sheet, ORDER.indexOf(key) * c, 0, c, c, x, y, 8 * scale, 8 * scale);
}
