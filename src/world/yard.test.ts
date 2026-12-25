import { describe, expect, test } from 'vitest';
import { YARD_SLOTS } from '../data';
import { isOpen, type Tile } from './grid';
import {
  KEEPER_START, NOTE_TILES, ROAM_TILES, YARD_DECOR_TILES, YARD_GRID, YARD_LEGEND, YARD_PX, YARD_ROWS, YARD_THINGS,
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
        if (edge) expect(['fence-h', 'fence-v'], `${tx},${ty}`).toContain(YARD_LEGEND[ch]!.art);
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
