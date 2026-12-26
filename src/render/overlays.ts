import type { OverlayKey } from './habits';
import { drawSoftIcon } from './soft/softIcons';

// The overlays over a pet (heart, zzz, sparkle, note), in the soft style (soft art, phase 3: soft/softIcons.ts). The old
// pixel cells are kept for the dev gallery only (art/old/overlays.txt).

/** Draws an overlay with its top-left at (x, y), 8 layout px square at `scale`: one soft picture made at the size it lands. */
export function drawOverlay(ctx: CanvasRenderingContext2D, key: OverlayKey, x: number, y: number, scale: number): void {
  drawSoftIcon(ctx, key, x, y, 8 * scale);
}
