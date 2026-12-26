import type { Stage } from '../core/types';
import { ADULT_SIZE, BABY_SIZE } from './sprites';
import type { FrameKey } from './sprites';
import { drawSoftHat, drawSoftHatIcon } from './soft/softHats';

// Hats on pets, in the soft style (soft art, phase 2: soft/softHats.ts), each placed by its species' own anchors. The
// old pixel cells and their anchors are kept for the dev gallery only (art/old/).

/** A hat icon's tile in layout px (the hat picker's and the Journal's): drawn at `scale`. */
const HAT_ICON = 12;

/**
 * Draws a worn hat on a pet frame drawn with its top-left at (x, y) at scale `s`, mirrored when `flip`: the soft hat on
 * its species' anchor for the hat's spot and the pose, its width following the anchor's. An unknown hat id, or a species
 * without soft art, draws nothing.
 */
export function drawHat(
  ctx: CanvasRenderingContext2D, hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, s: number, flip: boolean,
): void {
  drawSoftHat(ctx, hatId, speciesKey, stage, frame, x, y, (stage === 'adult' ? ADULT_SIZE : BABY_SIZE) * s, flip);
}

/**
 * A hat's picture on its own, centred in a tile 12 layout px square at `scale` with its top-left at (x, y), for the hat
 * picker and the Journal: the soft hat, made at the size it lands on the screen. An unknown id draws nothing.
 */
export function drawHatIcon(ctx: CanvasRenderingContext2D, hatId: number, x: number, y: number, scale: number): void {
  drawSoftHatIcon(ctx, hatId, x, y, HAT_ICON * scale);
}
