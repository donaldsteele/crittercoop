import type { TileArt } from '../render/worldArt';
import { makeGrid, type Tile, type View, type WalkGrid } from './grid';
import { MEADOW_GATES, MEADOW_ROWS, MEADOW_THINGS } from './meadow';
import { ORCHARD_GATES, ORCHARD_ROWS, ORCHARD_THINGS } from './orchard';
import { YARD_AREA, YARD_LEGEND, YARD_PX, type WorldThing } from './yard';

// Art data, not frozen, never in a save: the walkable world's three areas (v0.21.0). Each is 24 × 18 tiles; two-tile
// gates at rows 9–10 join the Yard's right fence to the Meadow's left edge, and the Meadow's right edge to the Orchard's
// left edge. Which area the keeper is in is never saved.

export type AreaKey = 'yard' | 'meadow' | 'orchard';

/** Two open gate tiles on an area's edge, where they lead, and the tile just inside where the keeper lands coming in. */
export interface Gate { tiles: readonly Tile[]; to: AreaKey; arrive: Tile }

export interface Area {
  key: AreaKey;
  rows: readonly string[];
  legend: Record<string, { art: TileArt; open: boolean }>;
  things: readonly WorldThing[];
  grid: WalkGrid;
  px: View;
  /** Open tiles with all 8 neighbours open: where pets roam. */
  roam: readonly Tile[];
  gates: readonly Gate[];
  /** The decor spots, one per YARD_SLOTS index; empty outside the Yard. */
  decorTiles: readonly Tile[];
}

/** Open tiles with all 8 neighbours open. */
function roamOf(grid: WalkGrid): Tile[] {
  const open = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < grid.w && ty < grid.h && grid.open[ty * grid.w + tx] === 1;
  const out: Tile[] = [];
  for (let ty = 0; ty < grid.h; ty++) for (let tx = 0; tx < grid.w; tx++) {
    let all = true;
    for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!open(tx + dx, ty + dy)) { all = false; break; }
    if (all) out.push({ tx, ty });
  }
  return out;
}

function buildArea(key: AreaKey, rows: readonly string[], things: readonly WorldThing[], gates: readonly Gate[]): Area {
  const footed = (tx: number, ty: number): boolean => things.some((f) => tx >= f.tx && tx < f.tx + f.w && ty >= f.ty && ty < f.ty + f.h);
  const grid = makeGrid(24, 18, (tx, ty) => YARD_LEGEND[rows[ty]![tx]!]!.open && !footed(tx, ty));
  return { key, rows, legend: YARD_LEGEND, things, grid, px: YARD_PX, roam: roamOf(grid), gates, decorTiles: [] };
}

export const AREAS: Readonly<Record<AreaKey, Area>> = {
  yard: YARD_AREA,
  meadow: buildArea('meadow', MEADOW_ROWS, MEADOW_THINGS, MEADOW_GATES),
  orchard: buildArea('orchard', ORCHARD_ROWS, ORCHARD_THINGS, ORCHARD_GATES),
};

/** The gate one of whose tiles is `t`, if any. */
export function gateAt(area: Area, t: Tile): Gate | undefined {
  return area.gates.find((g) => g.tiles.some((u) => u.tx === t.tx && u.ty === t.ty));
}

/**
 * The arrival tile in `to` for the gate that leads back to `from`: where the keeper lands walking from `from` into `to`.
 * The Yard and the Orchard share no gate; between them (or from `to` itself) it is `to`'s first gate's, the one toward the Meadow.
 */
export function arrivalFrom(to: AreaKey, from: AreaKey): Tile {
  const gates = AREAS[to].gates;
  return (gates.find((g) => g.to === from) ?? gates[0]!).arrive;
}
