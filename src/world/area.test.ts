import { describe, expect, test } from 'vitest';
import { AREAS, arrivalFrom, gateAt, type Area, type AreaKey } from './area';
import { chebyshev, isOpen, type Tile, type WalkGrid } from './grid';
import { MEADOW_BUSHES, STALL_THING } from './meadow';
import { TREE_THINGS } from './orchard';
import { ROAM_TILES, YARD_DECOR_TILES, YARD_GRID, YARD_ROWS, YARD_THINGS, useTileOf, type WorldThing } from './yard';

const key = (t: Tile) => `${t.tx},${t.ty}`;
const inFoot = (t: Tile, f: WorldThing) => t.tx >= f.tx && t.tx < f.tx + f.w && t.ty >= f.ty && t.ty < f.ty + f.h;
const KEYS: readonly AreaKey[] = ['yard', 'meadow', 'orchard'];
const all = (): Area[] => KEYS.map((k) => AREAS[k]);

/** Every open tile reachable from `from` over 8 neighbours with no corner cutting. */
function reach(g: WalkGrid, from: Tile): Set<string> {
  const seen = new Set([key(from)]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift()!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const n = { tx: c.tx + dx, ty: c.ty + dy };
      if ((dx || dy) && isOpen(g, n) && isOpen(g, { tx: c.tx + dx, ty: c.ty }) && isOpen(g, { tx: c.tx, ty: c.ty + dy }) && !seen.has(key(n))) {
        seen.add(key(n));
        queue.push(n);
      }
    }
  }
  return seen;
}

describe('the areas', () => {
  test('every area is 24 × 18 and its rows match its grid', () => {
    expect(Object.keys(AREAS).sort()).toEqual([...KEYS].sort());
    for (const a of all()) {
      expect(a.key).toBe(KEYS.find((k) => AREAS[k] === a));
      expect(a.rows, a.key).toHaveLength(18);
      expect(a.px).toEqual({ w: 768, h: 576 });
      expect([a.grid.w, a.grid.h]).toEqual([24, 18]);
      a.rows.forEach((row, ty) => {
        expect(row, `${a.key} row ${ty}`).toHaveLength(24);
        [...row].forEach((ch, tx) => {
          const t = { tx, ty };
          const cell = a.legend[ch];
          expect(cell, `${a.key} ${ch} at ${key(t)}`).toBeDefined();
          const footed = a.things.some((f) => inFoot(t, f));
          expect(isOpen(a.grid, t), `${a.key} ${key(t)}`).toBe(cell!.open && !footed);
          // the edge is fence or gate
          if (tx === 0 || ty === 0 || tx === 23 || ty === 17) expect(['fence-h', 'fence-v', 'gate'], `${a.key} ${key(t)}`).toContain(cell!.art);
        });
      });
    }
    // the Yard's area is the Yard
    expect(AREAS.yard.rows).toBe(YARD_ROWS);
    expect(AREAS.yard.grid).toBe(YARD_GRID);
    expect(AREAS.yard.things).toBe(YARD_THINGS);
    expect(AREAS.yard.roam).toBe(ROAM_TILES);
    expect(AREAS.yard.decorTiles).toBe(YARD_DECOR_TILES);
    expect(AREAS.meadow.decorTiles).toEqual([]);
    expect(AREAS.orchard.decorTiles).toEqual([]);
  });

  test("every gate tile is open and reachable from the area's arrival tiles", () => {
    for (const a of all()) {
      expect(a.gates.length, a.key).toBeGreaterThan(0);
      let open = 0;
      for (let ty = 0; ty < 18; ty++) for (let tx = 0; tx < 24; tx++) if (isOpen(a.grid, { tx, ty })) open++;
      for (const g of a.gates) {
        expect(isOpen(a.grid, g.arrive), `${a.key} arrive`).toBe(true);
        const seen = reach(a.grid, g.arrive);
        expect(seen.size, `${a.key}: one walkable component`).toBe(open);
        expect(g.tiles.map((t) => t.ty)).toEqual([9, 10]);
        for (const t of g.tiles) {
          expect(isOpen(a.grid, t), `${a.key} gate ${key(t)}`).toBe(true);
          expect(a.legend[a.rows[t.ty]![t.tx]!]!.art).toBe('gate');
          expect(seen.has(key(t)), `${a.key} gate ${key(t)}`).toBe(true);
          // a gate sits on the left or right edge; the tile beyond it is never walkable
          expect([0, 23]).toContain(t.tx);
          expect(isOpen(a.grid, { tx: t.tx === 0 ? -1 : 24, ty: t.ty })).toBe(false);
          expect(gateAt(a, t)).toBe(g);
        }
        // the arrival tile is one step inside, beside the gate, and not itself a gate
        expect(gateAt(a, g.arrive)).toBeUndefined();
        expect(Math.min(...g.tiles.map((t) => chebyshev(t, g.arrive)))).toBe(1);
        expect(g.arrive.tx).toBe(g.tiles[0]!.tx === 0 ? 1 : 22);
      }
      // only the gates' tiles use gate art
      let gateTiles = 0;
      a.rows.forEach((row, ty) => [...row].forEach((ch, tx) => {
        if (a.legend[ch]!.art === 'gate') { gateTiles++; expect(gateAt(a, { tx, ty }), `${a.key} ${key({ tx, ty })}`).toBeDefined(); }
      }));
      expect(gateTiles).toBe(a.gates.length * 2);
    }
    expect(gateAt(AREAS.yard, { tx: 12, ty: 9 })).toBeUndefined();
    expect(AREAS.yard.gates.map((g) => g.to)).toEqual(['meadow']);
    expect(AREAS.meadow.gates.map((g) => g.to).sort()).toEqual(['orchard', 'yard']);
    expect(AREAS.orchard.gates.map((g) => g.to)).toEqual(['meadow']);
    // the Yard opens in its right fence, the Meadow on both sides, the Orchard on its left
    expect(AREAS.yard.gates[0]!.tiles.every((t) => t.tx === 23)).toBe(true);
    expect(AREAS.meadow.gates.find((g) => g.to === 'yard')!.tiles.every((t) => t.tx === 0)).toBe(true);
    expect(AREAS.meadow.gates.find((g) => g.to === 'orchard')!.tiles.every((t) => t.tx === 23)).toBe(true);
    expect(AREAS.orchard.gates[0]!.tiles.every((t) => t.tx === 0)).toBe(true);
  });

  test('arrivalFrom pairs each gate with the gate that leads back', () => {
    for (const a of all()) for (const g of a.gates) {
      const back = AREAS[g.to].gates.find((b) => b.to === a.key)!;
      expect(back, `${a.key} -> ${g.to} has a way back`).toBeDefined();
      expect(arrivalFrom(g.to, a.key)).toEqual(back.arrive);
    }
    // yard -> meadow lands beside the Meadow's Yard gate; meadow -> yard lands beside the Yard's gate
    const inMeadow = arrivalFrom('meadow', 'yard');
    expect(inMeadow).toEqual({ tx: 1, ty: 9 });
    expect(gateAt(AREAS.meadow, { tx: 0, ty: inMeadow.ty })!.to).toBe('yard');
    const inYard = arrivalFrom('yard', 'meadow');
    expect(Math.min(...AREAS.yard.gates[0]!.tiles.map((t) => chebyshev(t, inYard)))).toBe(1);
    expect(isOpen(YARD_GRID, inYard)).toBe(true);
    expect(arrivalFrom('orchard', 'meadow')).toEqual({ tx: 1, ty: 9 });
    expect(arrivalFrom('meadow', 'orchard')).toEqual({ tx: 22, ty: 9 });
  });

  test('every use tile in every area is open and reachable', () => {
    const ids = new Set<string>();
    for (const a of all()) {
      const seen = reach(a.grid, a.gates[0]!.arrive);
      const taken = new Map<string, string>();
      const uses = new Set<string>();
      for (const f of a.things) {
        expect(ids.has(f.id), `${f.id} is unique across areas`).toBe(false);
        ids.add(f.id);
        expect(f.tx >= 1 && f.ty >= 1 && f.tx + f.w <= 23 && f.ty + f.h <= 17, f.id).toBe(true);
        for (let ty = f.ty; ty < f.ty + f.h; ty++) for (let tx = f.tx; tx < f.tx + f.w; tx++) {
          expect(taken.get(key({ tx, ty })), `${f.id} overlaps`).toBeUndefined();
          taken.set(key({ tx, ty }), f.id);
        }
        if (f.use === undefined) continue;
        const u = useTileOf(f);
        expect(isOpen(a.grid, u), `${a.key} ${f.id}`).toBe(true);
        expect(seen.has(key(u)), `${a.key} ${f.id}`).toBe(true);
        expect(gateAt(a, u), `${f.id} use tile is not a gate`).toBeUndefined();
        expect(uses.has(key(u)), `${f.id} use tile is its own`).toBe(false);
        uses.add(key(u));
      }
    }
  });

  test('MEADOW_BUSHES are slots 5–7, TREE_THINGS slots 0–4', () => {
    expect(MEADOW_BUSHES.map((t) => t.slot)).toEqual([5, 6, 7]);
    MEADOW_BUSHES.forEach((t, i) => {
      expect(t.id).toBe(`bush-${i + 6}`);
      expect([t.kind, t.use, t.w, t.h]).toEqual(['bush', 'forage', 2, 1]);
    });
    expect(TREE_THINGS.map((t) => t.slot)).toEqual([0, 1, 2, 3, 4]);
    TREE_THINGS.forEach((t) => expect([t.kind, t.use]).toEqual(['fruit-tree', 'tree']));
    expect([STALL_THING.kind, STALL_THING.use, STALL_THING.w, STALL_THING.h]).toEqual(['stall', 'stall', 2, 1]);
    expect(AREAS.meadow.things.filter((t) => t.kind === 'bush')).toEqual(MEADOW_BUSHES);
    expect(AREAS.meadow.things.filter((t) => t.kind === 'stall')).toEqual([STALL_THING]);
    expect(AREAS.meadow.things.filter((t) => t.kind === 'tree').length).toBeGreaterThanOrEqual(2);
    expect(AREAS.orchard.things.filter((t) => t.kind === 'fruit-tree')).toEqual(TREE_THINGS);
    // the stall stands near the middle top of the Meadow
    expect(STALL_THING.ty).toBeLessThanOrEqual(6);
    expect(Math.abs(STALL_THING.tx + STALL_THING.w / 2 - 12)).toBeLessThanOrEqual(2);
    // bushes and fruit trees only in their own areas
    expect(AREAS.yard.things.some((t) => t.kind === 'fruit-tree' || t.kind === 'stall' || (t.slot ?? 0) >= 5 && t.kind === 'bush')).toBe(false);
    expect(AREAS.orchard.things.some((t) => t.kind === 'bush')).toBe(false);
  });

  test('each area keeps at least 120 roam tiles', () => {
    const counts = Object.fromEntries(all().map((a) => [a.key, a.roam.length]));
    console.log('roam tiles', counts);
    for (const a of all()) {
      expect(a.roam.length, a.key).toBeGreaterThanOrEqual(120);
      for (const t of a.roam) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) expect(isOpen(a.grid, { tx: t.tx + dx, ty: t.ty + dy }), `${a.key} ${key(t)}`).toBe(true);
        expect(gateAt(a, t)).toBeUndefined();
      }
    }
  });

  test("no area's things cover a gate or arrival tile", () => {
    for (const a of all()) for (const g of a.gates) for (const t of [...g.tiles, g.arrive]) {
      for (const f of a.things) expect(inFoot(t, f), `${a.key}: ${f.id} on ${key(t)}`).toBe(false);
    }
  });
});
