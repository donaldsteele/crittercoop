// Expedition art: place icons, the runaway note and the signpost (expedition.png, 16×16
// cells). Like overlays.png it is a fixed-colour sheet, drawn without recolouring.

export type ExpeditionIcon = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore' | 'note' | 'signpost';

/** Cell order of expedition.png (96×16). */
export const EXPEDITION_ICONS: readonly ExpeditionIcon[] = ['mossy-woods', 'crystal-caves', 'cloud-peaks', 'sunken-shore', 'note', 'signpost'];

let sheet: HTMLImageElement | null = null;

export function preloadExpeditionArt(url = '/sprites/expedition.png'): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(); };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/** Draws an icon with its top-left at (x, y), `scale` canvas pixels per art pixel. */
export function drawExpeditionIcon(ctx: CanvasRenderingContext2D, icon: ExpeditionIcon, x: number, y: number, scale: number): void {
  if (!sheet) return;
  ctx.drawImage(sheet, EXPEDITION_ICONS.indexOf(icon) * 16, 0, 16, 16, x, y, 16 * scale, 16 * scale);
}
