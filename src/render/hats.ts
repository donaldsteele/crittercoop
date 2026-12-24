import { HATS, getHat } from '../data';
import type { HatSpot } from '../data';
import { HAT_ANCHORS } from '../data/hatAnchors';
import type { AnchorFrame, Point } from '../data/hatAnchors';
import type { Stage } from '../core/types';
import { ADULT_ART_SIZE, ART_SCALE, BABY_ART_SIZE } from './sprites';
import type { FrameKey } from './sprites';

/** A hat cell's side in art px: hats.png cells are drawn over baby art, hats-adult.png cells over adult art. */
export const HAT_CELL: Record<Stage, number> = { baby: 16, adult: 24 };
/** How far a hat may rise above the sprite box, and reach past either side of it, in layout px (art.test pins it). */
export const HAT_RISE = 1;
export const HAT_SIDE = 2;

const FRAME_SIZE: Record<Stage, number> = { baby: BABY_ART_SIZE, adult: ADULT_ART_SIZE };
const SHEET_URL: Record<Stage, string> = { baby: '/sprites/hats.png', adult: '/sprites/hats-adult.png' };
const sheets: Partial<Record<Stage, HTMLImageElement>> = {};

/** The HAT_ANCHORS frame for a pet frame: both idle frames share `idle`. */
export function anchorFrame(frame: FrameKey): AnchorFrame {
  return frame === 'idle0' || frame === 'idle1' ? 'idle' : frame;
}

/** Where a hat for `spot` sits on this species' frame, in frame art px; a frame without its own point uses `idle`. */
export function hatAnchor(speciesKey: string, stage: Stage, frame: FrameKey, spot: HatSpot): Point | undefined {
  const anchors = HAT_ANCHORS[speciesKey]?.[stage][spot];
  if (!anchors) return undefined;
  return anchors[anchorFrame(frame)] ?? anchors.idle;
}

/**
 * Where a hat cell is drawn for a frame whose top-left is at (x, y), at `s` canvas units per layout px: its bottom
 * centre sits on the anchor (mirrored to F - x when flipped), at the pet's own art density. Pure.
 */
export function hatBox(
  hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, s: number, flip: boolean,
): { x: number; y: number; w: number; cell: number; stage: Stage } | undefined {
  const hat = getHat(hatId);
  if (!hat) return undefined;
  const anchor = hatAnchor(speciesKey, stage, frame, hat.spot);
  if (!anchor) return undefined;
  const c = HAT_CELL[stage];
  const [ax, ay] = anchor;
  const axf = flip ? FRAME_SIZE[stage] - ax : ax;
  const k = s / ART_SCALE;
  return { x: x + (axf - c / 2) * k, y: y + (ay + 1 - c) * k, w: c * k, cell: c, stage };
}

/**
 * Loads both hat sheets. Never rejects: a sheet that fails to load just draws no hats. Uses decode(), which settles
 * on load or error; where an image has no decode() (jsdom in tests) the sheet counts as failed.
 */
export function preloadHats(): Promise<void> {
  const load = async (stage: Stage): Promise<void> => {
    try {
      const img = new Image();
      img.src = SHEET_URL[stage];
      await img.decode();
      sheets[stage] = img;
    } catch {
      // no sheet, no hats
    }
  };
  return Promise.all([load('baby'), load('adult')]).then(() => undefined);
}

/** Draws a worn hat on a pet frame drawn with its top-left at (x, y) at scale `s`, mirrored when `flip`. */
export function drawHat(
  ctx: CanvasRenderingContext2D, hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, s: number, flip: boolean,
): void {
  const sheet = sheets[stage];
  const box = hatBox(hatId, speciesKey, stage, frame, x, y, s, flip);
  if (!sheet || !box) return;
  const c = box.cell;
  const sx = HATS.findIndex((h) => h.id === hatId) * c;
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.save();
    ctx.translate(box.x + box.w, box.y);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, sx, 0, c, c, 0, 0, box.w, box.w);
    ctx.restore();
  } else {
    ctx.drawImage(sheet, sx, 0, c, c, box.x, box.y, box.w, box.w);
  }
}

/** A hat's picture on its own (the adult cell, 12 layout px square at `scale`), for the hat picker and the Journal. */
export function drawHatIcon(ctx: CanvasRenderingContext2D, hatId: number, x: number, y: number, scale: number): void {
  const sheet = sheets.adult;
  const i = HATS.findIndex((h) => h.id === hatId);
  if (!sheet || i < 0) return;
  const c = HAT_CELL.adult;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sheet, i * c, 0, c, c, x, y, (c / ART_SCALE) * scale, (c / ART_SCALE) * scale);
}
