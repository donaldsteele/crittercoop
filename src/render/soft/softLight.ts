import type { SeasonKey } from '../../data/seasons';
import type { View } from '../../world/grid';
import { clearPictures, drawPicture, hasPicture, picture, pictureFailed } from './softCache';
import { radial, softDensity } from './softKit';

// Art, not frozen: the light over the soft world (soft art, phase 1). One sun, from the top left: a warm glow there,
// cooling toward the far corner, and a soft vignette round the edges. It is laid over the finished frame in screen
// space, blended soft-light, from one cached picture for the view's size and season (only one is kept: a resized
// window or a new season gives up the old one).

interface Light {
  /** The glow at the sun, half way out, and at the far edge (soft-light: light colours lift, dark ones deepen). */
  glow: readonly [string, string, string];
  /** The vignette's colour at the corners. */
  edge: string;
}

const LIGHTS: Record<SeasonKey, Light> = {
  spring: { glow: ['rgba(255,244,214,0.72)', 'rgba(255,228,226,0.16)', 'rgba(56,64,128,0.3)'], edge: 'rgba(30,40,80,0.4)' },
  summer: { glow: ['rgba(255,244,190,0.75)', 'rgba(255,230,170,0.15)', 'rgba(40,60,120,0.35)'], edge: 'rgba(20,40,60,0.42)' },
  autumn: { glow: ['rgba(255,226,150,0.8)', 'rgba(255,200,130,0.2)', 'rgba(84,60,70,0.34)'], edge: 'rgba(52,34,30,0.42)' },
  winter: { glow: ['rgba(246,250,255,0.62)', 'rgba(220,234,255,0.14)', 'rgba(40,62,120,0.34)'], edge: 'rgba(26,40,80,0.4)' },
};

/** The light's picture for a view: the glow from the top left, then the vignette. Painted source-over, blended later. */
function paintLight(g: CanvasRenderingContext2D, view: View, light: Light): void {
  const { w, h } = view;
  const diag = Math.hypot(w, h);
  g.fillStyle = radial(g, w * 0.2, h * 0.1, 20, diag * 0.73, [[0, light.glow[0]], [0.5, light.glow[1]], [1, light.glow[2]]]);
  g.fillRect(0, 0, w, h);
  g.fillStyle = radial(g, w / 2, h / 2, diag * 0.3, diag * 0.6, [[0, 'rgba(20,40,60,0)'], [1, light.edge]]);
  g.fillRect(0, 0, w, h);
}

/** The light picture last asked for (its key and density): a different one drops it, so only one is ever kept. */
let shown = '';

/** The light picture's key for a view and season, the others dropped when it is a new one. */
function lightKey(view: View, season: SeasonKey | undefined, density: number): string {
  const key = `light:${season ?? 'summer'}:${view.w}x${view.h}`;
  if (shown !== `${key}@${density}`) {
    clearPictures('light:');
    shown = `${key}@${density}`;
  }
  return key;
}

/** The warm glow and soft vignette over the whole view, from the cached picture for the view's size and season. */
export function drawLight(ctx: CanvasRenderingContext2D, view: View, season: SeasonKey | undefined): void {
  const d = softDensity();
  const pic = lightKey(view, season, d);
  const before = ctx.globalCompositeOperation ?? 'source-over';
  ctx.globalCompositeOperation = 'soft-light';
  drawPicture(ctx, pic, view.w, view.h, 0, 0, (g) => paintLight(g, view, LIGHTS[season ?? 'summer']), d);
  ctx.globalCompositeOperation = before;
}

/** Paints the light's picture for the view and season ahead of drawLight (which then only blits it). */
export function warmLight(view: View, season: SeasonKey | undefined, density: number = softDensity()): void {
  picture(lightKey(view, season, density), view.w, view.h, (g) => paintLight(g, view, LIGHTS[season ?? 'summer']), density);
}

/** Whether the light's picture for the view and season is kept, or cannot be made just now (nothing to wait for). */
export function lightReady(view: View, season: SeasonKey | undefined, density: number = softDensity()): boolean {
  const key = `light:${season ?? 'summer'}:${view.w}x${view.h}`;
  return hasPicture(key, density) || pictureFailed(key, density);
}
