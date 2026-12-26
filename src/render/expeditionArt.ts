import { drawSoftIcon } from './soft/softIcons';

// Expedition art: the place icons, the runaway note and the signpost, in the soft style (soft art, phase 3:
// soft/softIcons.ts), each drawn 16 layout px square. The old pixel cells are kept for the dev gallery only
// (art/old/expedition.txt).

export type ExpeditionIcon = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore' | 'note' | 'signpost' | 'old-orchard';

/** Every expedition icon in the old sheet's order: the first four places, the runaway note, the signpost, then the Old Orchard. */
export const EXPEDITION_ICONS: readonly ExpeditionIcon[] = ['mossy-woods', 'crystal-caves', 'cloud-peaks', 'sunken-shore', 'note', 'signpost', 'old-orchard'];

/** Nothing to load any more: resolves at once. Kept for the older marketing pages that wait on it. */
export async function preloadExpeditionArt(): Promise<void> {}

/** Draws an icon with its top-left at (x, y), 16 layout px square at `scale` canvas px per layout px: one soft picture made at the size it lands. */
export function drawExpeditionIcon(ctx: CanvasRenderingContext2D, icon: ExpeditionIcon, x: number, y: number, scale: number): void {
  drawSoftIcon(ctx, `trip:${icon}`, x, y, 16 * scale);
}
