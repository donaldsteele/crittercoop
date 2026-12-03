import type { OverlayKey } from './habits';

const ORDER: readonly OverlayKey[] = ['heart', 'zzz', 'sparkle', 'note']; // overlays.png: 32x8, 8x8 each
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
  ctx.drawImage(sheet, ORDER.indexOf(key) * 8, 0, 8, 8, x, y, 8 * scale, 8 * scale);
}
