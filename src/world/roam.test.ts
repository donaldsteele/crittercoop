import { describe, expect, test } from 'vitest';
import { hash32 } from '../core/hash';
import { findPath } from './path';
import { chebyshev, isOpen, tileAt, tileCentre, TILE } from './grid';
import { ROAM_PATCH, ROAM_SPEED, ROAM_WINDOW_MS, roamAt, roamSpot } from './roam';
import { ROAM_TILES, YARD_GRID } from './yard';

const at = (seed: number, t: number, still = false) => roamAt(seed, t, still, YARD_GRID, ROAM_TILES);
const phaseOf = (seed: number) => hash32('roam-phase', seed) % ROAM_WINDOW_MS;

describe('roaming pets', () => {
  test('roamAt is deterministic for a seed and time, and stays on open tiles along its whole walk', () => {
    expect(ROAM_WINDOW_MS).toBe(20_000);
    expect(ROAM_SPEED).toBe(40);
    expect(ROAM_PATCH).toBe(4);
    for (const seed of [1, 7, 0xdeadbeef]) {
      for (let t = 0; t < 4 * ROAM_WINDOW_MS; t += 250) {
        const a = at(seed, t);
        expect(at(seed, t)).toEqual(a);
        expect(isOpen(YARD_GRID, tileAt(a.pos)), `${seed} @${t}`).toBe(true);
      }
    }
  });

  test('within a window the pet walks then rests at roamSpot(k); facing follows dx', () => {
    const seed = 42;
    const phase = phaseOf(seed);
    // find a window whose walk is non-empty and has some horizontal motion
    let k = 1;
    let path = findPath(YARD_GRID, roamSpot(seed, k - 1, ROAM_TILES), roamSpot(seed, k, ROAM_TILES))!;
    while (path.length === 0 || path.every((p, i) => p.tx === (i ? path[i - 1]! : roamSpot(seed, k - 1, ROAM_TILES)).tx)) {
      k++;
      path = findPath(YARD_GRID, roamSpot(seed, k - 1, ROAM_TILES), roamSpot(seed, k, ROAM_TILES))!;
    }
    const start = k * ROAM_WINDOW_MS - phase;
    const from = roamSpot(seed, k - 1, ROAM_TILES);
    const to = roamSpot(seed, k, ROAM_TILES);
    expect(chebyshev(from, to)).toBeLessThanOrEqual(2 * ROAM_PATCH);
    const walkMs = Math.min((path.length * TILE / ROAM_SPEED) * 1000, ROAM_WINDOW_MS - 2000);
    const s0 = at(seed, start);
    expect(s0.pos).toEqual(tileCentre(from));
    expect(s0.moving).toBe(true);
    // halfway along the first step
    const first = path[0]!;
    const mid = at(seed, start + walkMs / path.length / 2);
    const a = tileCentre(from), b = tileCentre(first);
    expect(mid.pos.x).toBeCloseTo((a.x + b.x) / 2, 6);
    expect(mid.pos.y).toBeCloseTo((a.y + b.y) / 2, 6);
    if (first.tx !== from.tx) expect(mid.facing).toBe(first.tx > from.tx ? 'right' : 'left');
    // the last horizontal step decides the resting facing
    const pts = [from, ...path];
    let last: 'left' | 'right' = 'right';
    for (let i = 1; i < pts.length; i++) if (pts[i]!.tx !== pts[i - 1]!.tx) last = pts[i]!.tx > pts[i - 1]!.tx ? 'right' : 'left';
    const rest = at(seed, start + walkMs + 1);
    expect(rest.pos).toEqual(tileCentre(to));
    expect(rest.moving).toBe(false);
    expect(rest.facing).toBe(last);
    expect(at(seed, start + ROAM_WINDOW_MS - 1)).toEqual(rest);
  });

  test('roamAt works at epoch times like Date.UTC(2026, 11, 24) without losing precision', () => {
    const t0 = Date.UTC(2026, 11, 24);
    for (const seed of [3, 99]) {
      let prev = at(seed, t0);
      for (let dt = 16; dt < 3 * ROAM_WINDOW_MS; dt += 16) {
        const p = at(seed, t0 + dt);
        expect(isOpen(YARD_GRID, tileAt(p.pos))).toBe(true);
        // a frame never jumps more than one frame's walk
        expect(Math.hypot(p.pos.x - prev.pos.x, p.pos.y - prev.pos.y), `${seed} +${dt}`).toBeLessThanOrEqual(2);
        prev = p;
      }
    }
  });

  test('still pets stand at their rest spot and do not move as time passes', () => {
    const seed = 1234;
    const spot = roamSpot(seed, hash32('roam-rest', seed), ROAM_TILES);
    for (const t of [0, 5_000, 123_456, Date.UTC(2026, 11, 24)]) {
      expect(at(seed, t, true)).toEqual({ pos: tileCentre(spot), facing: 'right', moving: false });
    }
  });

  test('two seeds pick different home patches across 50 seeds (not all one anchor)', () => {
    const anchors = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const anchor = ROAM_TILES[hash32('roam-home', seed) % ROAM_TILES.length]!;
      anchors.add(`${anchor.tx},${anchor.ty}`);
      for (let k = 0; k < 5; k++) expect(chebyshev(roamSpot(seed, k, ROAM_TILES), anchor)).toBeLessThanOrEqual(ROAM_PATCH);
    }
    expect(anchors.size).toBeGreaterThan(10);
  });
});
