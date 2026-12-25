import { describe, expect, it } from 'vitest';
import { FORAGE_REGROW_MS, FORAGE_SPOTS, GARDEN_BEDS, GARDEN_RIPEN_MS, POND_DIP_MS, POND_WINDOW_MS, POND_WINDOW_SLOW_MS, ORCHARD_DROPS, TREE_REGROW_MS } from '../data';
import { newCoop } from './coop';
import { testEnv } from './env';
import type { CoopState } from './types';
import { bedState, pickBed, plantBed, pondDipAt, reelIn, reelOutcome, searchSpot, shakeTree, spotReadyAt, treeReadyAt, waterBed } from './worldGather';

const T = 1_700_000_000_000;
const coop = (): CoopState => ok(newCoop('W', testEnv(T, 1))).coop;
const total = (inv: Record<number, number>): number => Object.values(inv).reduce((a, b) => a + b, 0);
const sum = (f: Record<number, number>): number => total(f);
const ok = <R extends { ok: boolean }>(r: R): Extract<R, { ok: true }> => {
  if (!r.ok) throw new Error('expected ok');
  return r as Extract<R, { ok: true }>;
};

describe('garden', () => {
  it('a bed goes empty → dry → growing → ripe → empty', () => {
    let c = coop();
    expect(bedState(c, 0, T)).toEqual({ kind: 'empty' });
    c = ok(plantBed(c, 0, T)).coop;
    expect(bedState(c, 0, T)).toEqual({ kind: 'dry' });
    c = ok(waterBed(c, 0, T)).coop;
    expect(bedState(c, 0, T + GARDEN_RIPEN_MS - 1)).toEqual({ kind: 'growing', ripeAt: T + GARDEN_RIPEN_MS });
    expect(bedState(c, 0, T + GARDEN_RIPEN_MS)).toEqual({ kind: 'ripe' });
    const before = c.tally?.gather ?? 0;
    const p = ok(pickBed(c, 0, T + GARDEN_RIPEN_MS));
    expect(sum(p.found)).toBe(3);
    for (const id of Object.keys(p.found)) expect([1, 3, 10]).toContain(Number(id));
    for (const [id, n] of Object.entries(p.found)) expect(p.coop.inventory[Number(id)]).toBe((c.inventory[Number(id)] ?? 0) + n);
    expect(p.coop.tally?.gather).toBe(before + 1);
    expect(bedState(p.coop, 0, T + GARDEN_RIPEN_MS)).toEqual({ kind: 'empty' });
    expect(p.coop).not.toHaveProperty('garden');
  });

  it('water returns ripeAt and a second bed keeps the garden field', () => {
    let c = ok(plantBed(coop(), 0, T)).coop;
    c = ok(plantBed(c, 1, T)).coop;
    const w = ok(waterBed(c, 0, T + 5));
    expect(w.ripeAt).toBe(T + 5 + GARDEN_RIPEN_MS);
    const p = ok(pickBed(w.coop, 0, w.ripeAt));
    expect(p.coop.garden).toEqual({ 1: { planted: T } });
  });

  it('pick is deterministic per slot and plantedAt', () => {
    const run = (slot: number, at: number): Record<number, number> => {
      const c = ok(waterBed(ok(plantBed(coop(), slot, at)).coop, slot, at)).coop;
      return ok(pickBed(c, slot, at + GARDEN_RIPEN_MS)).found;
    };
    expect(run(0, T)).toEqual(run(0, T));
    const draws = new Set<string>();
    for (let t = 0; t < 40; t++) for (const s of [0, 1, 2]) draws.add(JSON.stringify(run(s, T + t)));
    expect(draws.size).toBeGreaterThan(1);
  });

  it('a bed watered after now (clock set back) stays growing', () => {
    let c = ok(plantBed(coop(), 1, T)).coop;
    c = { ...c, garden: { 1: { planted: T, watered: T + 10_000 } } };
    expect(bedState(c, 1, T)).toEqual({ kind: 'growing', ripeAt: T + 10_000 + GARDEN_RIPEN_MS });
    expect(pickBed(c, 1, T)).toEqual({ ok: false, error: 'not-ripe' });
  });

  it('plant, water and pick refuse the wrong state and slots −1, 3 and 1.5', () => {
    const c = coop();
    expect(GARDEN_BEDS).toBe(3);
    for (const s of [-1, 3, 1.5]) {
      expect(plantBed(c, s, T)).toEqual({ ok: false, error: 'bad-slot' });
      expect(waterBed(c, s, T)).toEqual({ ok: false, error: 'bad-slot' });
      expect(pickBed(c, s, T)).toEqual({ ok: false, error: 'bad-slot' });
    }
    expect(waterBed(c, 0, T)).toEqual({ ok: false, error: 'not-dry' });
    expect(pickBed(c, 0, T)).toEqual({ ok: false, error: 'not-ripe' });
    const dry = ok(plantBed(c, 0, T)).coop;
    expect(plantBed(dry, 0, T)).toEqual({ ok: false, error: 'not-empty' });
    expect(pickBed(dry, 0, T)).toEqual({ ok: false, error: 'not-ripe' });
    const wet = ok(waterBed(dry, 0, T)).coop;
    expect(plantBed(wet, 0, T)).toEqual({ ok: false, error: 'not-empty' });
    expect(waterBed(wet, 0, T)).toEqual({ ok: false, error: 'not-dry' });
    expect(pickBed(wet, 0, T + 1)).toEqual({ ok: false, error: 'not-ripe' });
  });
});

describe('bushes', () => {
  it('a bush searched is not ready until FORAGE_REGROW_MS', () => {
    const c = coop();
    expect(spotReadyAt(c, 2)).toBe(0);
    const s = ok(searchSpot(c, 2, T));
    expect(sum(s.found)).toBe(2);
    for (const id of Object.keys(s.found)) expect([9, 4]).toContain(Number(id));
    expect(s.coop.tally?.gather).toBe((c.tally?.gather ?? 0) + 1);
    expect(spotReadyAt(s.coop, 2)).toBe(T + FORAGE_REGROW_MS);
    expect(searchSpot(s.coop, 2, T + FORAGE_REGROW_MS - 1)).toEqual({ ok: false, error: 'not-ready' });
    expect(ok(searchSpot(s.coop, 2, T + FORAGE_REGROW_MS)).coop.forage?.[2]).toBe(T + FORAGE_REGROW_MS);
    expect(searchSpot(c, -1, T)).toEqual({ ok: false, error: 'bad-slot' });
    expect(searchSpot(c, FORAGE_SPOTS, T)).toEqual({ ok: false, error: 'bad-slot' });
    expect(searchSpot(c, 0.5, T)).toEqual({ ok: false, error: 'bad-slot' });
  });
});

describe('pond', () => {
  it('pondDipAt is within 2000–5000 ms and deterministic', () => {
    for (let i = 0; i < 50; i++) {
      const at = T + i * 7919;
      const d = pondDipAt(at) - at;
      expect(d).toBeGreaterThanOrEqual(POND_DIP_MS[0]);
      expect(d).toBeLessThanOrEqual(POND_DIP_MS[1]);
      expect(pondDipAt(at)).toBe(pondDipAt(at));
    }
  });

  it('reelOutcome early, caught at the dip and at dip+1499, late at dip+1500; slow catches at dip+2999', () => {
    const dip = pondDipAt(T);
    expect(reelOutcome(T, dip - 1, false)).toBe('early');
    expect(reelOutcome(T, dip, false)).toBe('caught');
    expect(reelOutcome(T, dip + POND_WINDOW_MS - 1, false)).toBe('caught');
    expect(reelOutcome(T, dip + POND_WINDOW_MS, false)).toBe('late');
    expect(reelOutcome(T, dip + POND_WINDOW_SLOW_MS - 1, true)).toBe('caught');
    expect(reelOutcome(T, dip + POND_WINDOW_SLOW_MS, true)).toBe('late');
  });

  it('reelIn caught adds one fish from [2, 8] and one gather; early and late change nothing', () => {
    const c = coop();
    const dip = pondDipAt(T);
    const r = ok(reelIn(c, T, dip, false, dip));
    expect(r.outcome).toBe('caught');
    expect(sum(r.found)).toBe(1);
    expect([2, 8]).toContain(Number(Object.keys(r.found)[0]));
    expect(total(r.coop.inventory)).toBe(total(c.inventory) + 1);
    expect(r.coop.tally?.gather).toBe((c.tally?.gather ?? 0) + 1);
    const early = ok(reelIn(c, T, dip - 1, false, dip));
    expect(early.outcome).toBe('early');
    expect(early.coop).toBe(c);
    expect(early.found).toEqual({});
    const late = ok(reelIn(c, T, dip + POND_WINDOW_MS, false, dip));
    expect(late.outcome).toBe('late');
    expect(late.coop).toBe(c);
  });
});

describe('orchard and meadow bushes (v0.21.0)', () => {
  const APRIL = new Date(2026, 3, 10, 12).getTime();
  const off = (c: CoopState): CoopState => ({ ...c, settings: { ...c.settings, seasons: { off: true } } });

  it('shake gives 2 from the orchard table and is bare for TREE_REGROW_MS', () => {
    const c = off(coop());
    expect(treeReadyAt(c, 0)).toBe(0);
    const s = ok(shakeTree(c, 0, T));
    expect(sum(s.found)).toBe(2);
    for (const id of Object.keys(s.found)) expect(ORCHARD_DROPS.map((d) => d[0])).toContain(Number(id));
    expect(s.coop.tally?.gather).toBe((c.tally?.gather ?? 0) + 1);
    expect(treeReadyAt(s.coop, 0)).toBe(T + TREE_REGROW_MS);
    expect(shakeTree(s.coop, 0, T + TREE_REGROW_MS - 1)).toEqual({ ok: false, error: 'not-ready' });
    expect(ok(shakeTree(s.coop, 0, T + TREE_REGROW_MS)).coop.orchard?.[0]).toBe(T + TREE_REGROW_MS);
    expect(shakeTree(c, 5, T)).toEqual({ ok: false, error: 'bad-slot' });
    expect(shakeTree(c, -1, T)).toEqual({ ok: false, error: 'bad-slot' });
    expect(shakeTree(c, 0.5, T)).toEqual({ ok: false, error: 'bad-slot' });
    expect(ok(shakeTree(c, 1, T))).toEqual(ok(shakeTree(c, 1, T)));
  });

  it("pins the frozen hash label 'orchard-shake': fixed finds for fixed (slot, T), seasons off", () => {
    const c = off(coop());
    expect(ok(shakeTree(c, 3, T)).found).toEqual({ 3: 1, 10: 1 });
    expect(ok(shakeTree(c, 4, T)).found).toEqual({ 1: 1, 3: 1 });
  });

  it('in spring the strawberry (11) can drop; with seasons off it never does', () => {
    const on = coop();
    let seen = 0, seenOff = 0;
    for (let i = 0; i < 200; i++) {
      seen += ok(shakeTree(on, i % 5, APRIL + i * 7919)).found[11] ?? 0;
      seenOff += ok(shakeTree(off(on), i % 5, APRIL + i * 7919)).found[11] ?? 0;
    }
    expect(seen).toBeGreaterThan(0);
    expect(seenOff).toBe(0);
  });

  it('meadow bush slots 5–7 search and regrow like yard bushes; slot 8 refuses', () => {
    expect(FORAGE_SPOTS).toBe(8);
    for (const slot of [5, 6, 7]) {
      const s = ok(searchSpot(coop(), slot, T));
      expect(sum(s.found)).toBe(2);
      expect(spotReadyAt(s.coop, slot)).toBe(T + FORAGE_REGROW_MS);
      expect(searchSpot(s.coop, slot, T + FORAGE_REGROW_MS - 1)).toEqual({ ok: false, error: 'not-ready' });
      expect(ok(searchSpot(s.coop, slot, T + FORAGE_REGROW_MS)).coop.forage?.[slot]).toBe(T + FORAGE_REGROW_MS);
    }
    expect(searchSpot(coop(), 8, T)).toEqual({ ok: false, error: 'bad-slot' });
  });
});
