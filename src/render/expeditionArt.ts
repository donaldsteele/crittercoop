// Expedition art: place icons, the runaway note and the signpost (expedition.png, 32×32
// cells drawn 16 layout px square). Like overlays.png it is a fixed-colour sheet, drawn without recolouring.

import { ART_SCALE } from './sprites';

export type ExpeditionIcon = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore' | 'note' | 'signpost' | 'old-orchard';

/** Cell order of expedition.png (192×32, each cell drawn 16 layout px square). */
export const EXPEDITION_ICONS: readonly ExpeditionIcon[] = ['mossy-woods', 'crystal-caves', 'cloud-peaks', 'sunken-shore', 'note', 'signpost', 'old-orchard'];

let sheet: HTMLImageElement | null = null;

export function preloadExpeditionArt(url = '/sprites/expedition.png'): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(); };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/** Draws an icon with its top-left at (x, y), 16 layout px square at `scale` canvas px per layout px. */
export function drawExpeditionIcon(ctx: CanvasRenderingContext2D, icon: ExpeditionIcon, x: number, y: number, scale: number): void {
  if (!sheet) return;
  const c = 16 * ART_SCALE;
  ctx.imageSmoothingEnabled = false; // pixel art stays crisp on a smooth canvas
  ctx.drawImage(sheet, EXPEDITION_ICONS.indexOf(icon) * c, 0, c, c, x, y, 16 * scale, 16 * scale);
}
