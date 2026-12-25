import { describe, expect, test } from 'vitest';
import { YARD_SLOTS } from '../data';
import { isOpen, type Tile } from './grid';
import {
  BED_THINGS, BUSH_THINGS, KEEPER_START, YARD_AREA, POND_THING, POT_THING, TOYBOX_THING, NOTE_TILES, ROAM_TILES, YARD_DECOR_TILES, YARD_GRID, YARD_LEGEND, YARD_PX, YARD_ROWS, YARD_THINGS,
  useTileOf, type WorldThing,
} from './yard';

const key = (t: Tile) => `${t.tx},${t.ty}`;
const inFoot = (t: Tile, f: WorldThing) => t.tx >= f.tx && t.tx < f.tx + f.w && t.ty >= f.ty && t.ty < f.ty + f.h;

/** Every open tile reachable from `from` over 8 neighbours with no corner cutting. */
function reach(from: Tile): Set<string> {
  const seen = new Set([key(from)]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift()!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const n = { tx: c.tx + dx, ty: c.ty + dy };
      if ((dx || dy) && isOpen(YARD_GRID, n) && isOpen(YARD_GRID, { tx: c.tx + dx, ty: c.ty }) && isOpen(YARD_GRID, { tx: c.tx, ty: c.ty + dy }) && !seen.has(key(n))) {
        seen.add(key(n));
        queue.push(n);
      }
    }
  }
  return seen;
}

describe('the Yard', () => {
  test('YARD_ROWS is 24×18, every char is in YARD_LEGEND, and the edge is fence', () => {
    expect(YARD_ROWS).toHaveLength(18);
    expect(YARD_PX).toEqual({ w: 768, h: 576 });
    YARD_ROWS.forEach((row, ty) => {
      expect(row, `row ${ty}`).toHaveLength(24);
      [...row].forEach((ch, tx) => {
        expect(YARD_LEGEND[ch], `${ch} at ${tx},${ty}`).toBeDefined();
        const edge = tx === 0 || ty === 0 || tx === 23 || ty === 17;
        if (edge) expect(tx === 23 && (ty === 9 || ty === 10) ? ['gate'] : ['fence-h', 'fence-v'], `${tx},${ty}`).toContain(YARD_LEGEND[ch]!.art);
      });
    });
    for (const ch of ['.', ',', '*', '=']) expect(YARD_LEGEND[ch]!.open).toBe(true);
    for (const ch of ['^', 'v', '-', '|']) expect(YARD_LEGEND[ch]!.open).toBe(false);
    expect(YARD_ROWS.join('')).toContain('^');
    expect(YARD_ROWS.join('')).toContain('v');
    expect(YARD_ROWS.join('')).toContain('=');
    expect(YARD_GRID.w).toBe(24);
    expect(YARD_GRID.h).toBe(18);
  });

  test('every open tile of YARD_GRID is reachable from KEEPER_START (one component)', () => {
    expect(isOpen(YARD_GRID, KEEPER_START)).toBe(true);
    const seen = reach(KEEPER_START);
    let open = 0;
    for (let ty = 0; ty < 18; ty++) for (let tx = 0; tx < 24; tx++) {
      const t = { tx, ty };
      const legendOpen = YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.open;
      const footed = YARD_THINGS.some((f) => inFoot(t, f));
      expect(isOpen(YARD_GRID, t), key(t)).toBe(legendOpen && !footed);
      if (isOpen(YARD_GRID, t)) {
        open++;
        expect(seen.has(key(t)), `unreachable ${key(t)}`).toBe(true);
      }
    }
    expect(seen.size).toBe(open);
  });

  test('the nest and board each have a reachable useTileOf, and no footprint overlaps another or leaves the map', () => {
    const kinds = YARD_THINGS.map((t) => t.kind);
    expect(kinds.filter((k) => k === 'house')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'tree').length).toBeGreaterThanOrEqual(4);
    expect(kinds.filter((k) => k === 'bush').length).toBeGreaterThanOrEqual(3);
    const seen = reach(KEEPER_START);
    for (const id of ['nest', 'board'] as const) {
      const thing = YARD_THINGS.find((t) => t.id === id)!;
      expect(thing.kind).toBe(id);
      expect(thing.use).toBe(id);
      const use = useTileOf(thing);
      expect(use).toEqual({ tx: Math.floor(thing.tx + thing.w / 2), ty: thing.ty + thing.h });
      expect(seen.has(key(use)), id).toBe(true);
    }
    const ids = new Set<string>();
    const taken = new Map<string, string>();
    for (const f of YARD_THINGS) {
      expect(ids.has(f.id), f.id).toBe(false);
      ids.add(f.id);
      expect(f.tx >= 1 && f.ty >= 1 && f.tx + f.w <= 23 && f.ty + f.h <= 17, f.id).toBe(true);
      for (let ty = f.ty; ty < f.ty + f.h; ty++) for (let tx = f.tx; tx < f.tx + f.w; tx++) {
        expect(taken.get(key({ tx, ty })), `${f.id} overlaps`).toBeUndefined();
        taken.set(key({ tx, ty }), f.id);
      }
    }
  });

  test('YARD_DECOR_TILES has one tile per YARD_SLOTS index: slots 0-1 on bank tiles, 2-9 distinct, open and outside every footprint', () => {
    expect(YARD_DECOR_TILES).toHaveLength(YARD_SLOTS.length);
    YARD_DECOR_TILES.forEach((t, slot) => {
      const ch = YARD_ROWS[t.ty]![t.tx]!;
      if (YARD_SLOTS[slot] === 'back') expect(ch, `slot ${slot}`).toBe('^');
      else {
        expect(isOpen(YARD_GRID, t), `slot ${slot}`).toBe(true);
        expect(YARD_THINGS.some((f) => inFoot(t, f)), `slot ${slot}`).toBe(false);
      }
    });
    expect(new Set(YARD_DECOR_TILES.map(key)).size).toBe(YARD_DECOR_TILES.length);
  });

  test('ROAM_TILES holds at least 40 tiles, none closed, none a NOTE_TILE', () => {
    expect(ROAM_TILES.length).toBeGreaterThanOrEqual(40);
    expect(NOTE_TILES).toHaveLength(4);
    const house = YARD_THINGS.find((t) => t.kind === 'house')!;
    for (const n of NOTE_TILES) {
      expect(isOpen(YARD_GRID, n), key(n)).toBe(true);
      expect(Math.max(0, house.tx - n.tx, n.tx - (house.tx + house.w - 1)) <= 2 && n.ty >= house.ty && n.ty <= house.ty + house.h + 1, `near house ${key(n)}`).toBe(true);
    }
    const notes = new Set(NOTE_TILES.map(key));
    const door = [{ tx: house.tx + house.w / 2 - 1, ty: house.ty + house.h }, { tx: house.tx + house.w / 2, ty: house.ty + house.h }];
    for (const t of ROAM_TILES) {
      expect(isOpen(YARD_GRID, t), key(t)).toBe(true);
      expect(notes.has(key(t)), key(t)).toBe(false);
      for (const d of door) expect(key(t)).not.toBe(key(d));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) expect(isOpen(YARD_GRID, { tx: t.tx + dx, ty: t.ty + dy })).toBe(true);
    }
  });
});

describe('the gate (v0.21.0)', () => {
  test('the right fence opens at rows 9–10 into the Meadow, open tiles in YARD_GRID; YARD_AREA is the Yard', () => {
    expect(YARD_ROWS[9]![23]).toBe('>');
    expect(YARD_ROWS[10]![23]).toBe('>');
    expect(YARD_LEGEND['>']).toEqual({ art: 'gate', open: true });
    expect(YARD_LEGEND['<']).toEqual({ art: 'gate', open: true });
    expect(isOpen(YARD_GRID, { tx: 23, ty: 9 })).toBe(true);
    expect(isOpen(YARD_GRID, { tx: 23, ty: 10 })).toBe(true);
    expect(YARD_ROWS.join('').replace(/[^<>]/g, '')).toBe('>>');
    expect(YARD_AREA.gates).toEqual([{ tiles: [{ tx: 23, ty: 9 }, { tx: 23, ty: 10 }], to: 'meadow', arrive: { tx: 22, ty: 9 } }]);
    expect([YARD_AREA.key, YARD_AREA.rows, YARD_AREA.grid, YARD_AREA.roam, YARD_AREA.decorTiles]).toEqual(['yard', YARD_ROWS, YARD_GRID, ROAM_TILES, YARD_DECOR_TILES]);
  });
});

describe('the path', () => {
  test('starts on the two tiles in front of the house door and runs straight down from them', () => {
    const house = YARD_THINGS.find((t) => t.kind === 'house')!;
    const below = house.ty + house.h;
    const door = [house.tx + house.w / 2 - 1, house.tx + house.w / 2];
    for (let ty = below; ty < below + 4; ty++) {
      const cols = [...YARD_ROWS[ty]!].flatMap((ch, tx) => (ch === '=' ? [tx] : []));
      expect(cols, `row ${ty}`).toEqual(door);
    }
  });
});

describe('the gathering spots (v0.20.0)', () => {
  test('every use tile is open and reachable from KEEPER_START', () => {
    const seen = reach(KEEPER_START);
    const used = YARD_THINGS.filter((t) => t.use !== undefined);
    expect(used.length).toBe(2 + 3 + 1 + 5 + 1 + 1);
    const tiles = new Set<string>();
    for (const t of used) {
      const u = useTileOf(t);
      expect(isOpen(YARD_GRID, u), t.id).toBe(true);
      expect(seen.has(key(u)), t.id).toBe(true);
      tiles.add(key(u));
    }
    expect(tiles.size, 'use tiles are distinct').toBe(used.length);
  });

  test('no thing covers a YARD_DECOR_TILES or NOTE_TILES tile', () => {
    for (const t of [...YARD_DECOR_TILES, ...NOTE_TILES]) {
      for (const f of YARD_THINGS) expect(inFoot(t, f), `${f.id} on ${key(t)}`).toBe(false);
    }
  });

  test('BED_THINGS has slots 0–2 and BUSH_THINGS slots 0–4, in order', () => {
    expect(BED_THINGS.map((t) => t.slot)).toEqual([0, 1, 2]);
    expect(BUSH_THINGS.map((t) => t.slot)).toEqual([0, 1, 2, 3, 4]);
    BED_THINGS.forEach((t) => { expect(t.kind).toBe('bed'); expect(t.use).toBe('bed'); expect([t.w, t.h]).toEqual([1, 1]); });
    BUSH_THINGS.forEach((t, i) => { expect(t.id).toBe(`bush-${i + 1}`); expect(t.kind).toBe('bush'); expect(t.use).toBe('forage'); });
    expect(YARD_THINGS.filter((t) => t.kind === 'bush')).toEqual(BUSH_THINGS);
    expect(YARD_THINGS.filter((t) => t.kind === 'bed')).toEqual(BED_THINGS);
    // side by side, in a row
    expect(BED_THINGS.map((t) => t.tx)).toEqual([BED_THINGS[0]!.tx, BED_THINGS[0]!.tx + 1, BED_THINGS[0]!.tx + 2]);
    expect(new Set(BED_THINGS.map((t) => t.ty)).size).toBe(1);
    for (const t of [...BED_THINGS, ...BUSH_THINGS, POND_THING, POT_THING, TOYBOX_THING]) expect(YARD_THINGS).toContain(t);
  });

  test('the pond is a 4×2 water area its footprint covers; the pot and toy box flank the house', () => {
    expect([POND_THING.kind, POND_THING.use, POND_THING.w, POND_THING.h]).toEqual(['pond', 'pond', 4, 2]);
    for (let ty = 0; ty < 18; ty++) for (let tx = 0; tx < 24; tx++) {
      const art = YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.art;
      expect(art === 'water' || art === 'water-edge', key({ tx, ty })).toBe(inFoot({ tx, ty }, POND_THING));
    }
    expect(YARD_LEGEND['~']).toEqual({ art: 'water', open: false });
    expect(YARD_LEGEND['w']).toEqual({ art: 'water-edge', open: false });
    expect(POND_THING.tx + POND_THING.w).toBeLessThanOrEqual(12);
    expect(POND_THING.ty).toBeGreaterThanOrEqual(9);
    expect(BED_THINGS[0]!.tx).toBeGreaterThanOrEqual(12);
    expect(BED_THINGS[0]!.ty).toBeGreaterThanOrEqual(9);
    expect([POT_THING.kind, POT_THING.use, TOYBOX_THING.kind, TOYBOX_THING.use]).toEqual(['pot', 'pot', 'toybox', 'toybox']);
    const house = YARD_THINGS.find((t) => t.kind === 'house')!;
    const sides = [POT_THING, TOYBOX_THING].map((t) => (t.tx + 1 === house.tx ? 'left' : t.tx === house.tx + house.w ? 'right' : 'no'));
    expect(sides.sort()).toEqual(['left', 'right']);
  });

  test('ROAM_TILES still holds at least 120 tiles', () => {
    expect(ROAM_TILES.length).toBeGreaterThanOrEqual(120);
  });
});
