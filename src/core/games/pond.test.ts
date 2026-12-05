import { describe, expect, it } from 'vitest';
import { POND_RULES as R, KITCHEN_TUNING } from '../../data';
import { newPond, pondInput, pondSpeed, pondWidth, pondZones, stepPond, zoneNow } from './pond';
import type { PondState } from './pond';

const { durationMs: DURATION, tiers: TIERS } = KITCHEN_TUNING.pond;
const SEED = 99;
const SEEDS = Array.from({ length: 30 }, (_, i) => 3 + i * 7919);
const FRAME = 16;

function runTo(s: PondState, to: number): PondState {
  let cur = s;
  while (!cur.done && cur.t < to) cur = stepPond(cur, Math.min(FRAME, to - cur.t));
  return cur;
}
/**
 * A scripted player. For attempt k it waits for the marker to cross the point `offsets[k % n]` half-widths from the
 * zone's centre (alternating sides) and casts there; an offset above 1 is a miss.
 */
function play(seed: number, offsets: readonly number[]): PondState {
  let s = newPond(seed);
  let k = 0;
  while (!s.done) {
    const prev = s.pos;
    s = stepPond(s, FRAME);
    const z = zoneNow(s);
    if (!z) continue;
    const target = z.centre + offsets[k % offsets.length]! * (k % 2 ? -1 : 1) * (z.width / 2);
    if ((prev - target) * (s.pos - target) <= 0) {
      s = pondInput(s);
      k++;
    }
  }
  return s;
}
const DEAD_CENTRE = [0];
/** One cast in eight misses (1.5 half-widths off); the rest land 0.3-0.9 off centre. */
const AVERAGE = [0.3, 0.6, 0.9, 0.5, 1.5, 0.4, 0.7, 0.8];

describe('pond zones', () => {
  it('are the same for the same seed and differ between seeds', () => {
    expect(pondZones(SEED)).toEqual(pondZones(SEED));
    expect(pondZones(SEED)).not.toEqual(pondZones(SEED + 1));
  });
  it('keep a whole zone on the bar', () => {
    for (const c of pondZones(SEED)) {
      expect(c - R.widthStart / 2).toBeGreaterThanOrEqual(0);
      expect(c + R.widthStart / 2).toBeLessThanOrEqual(1);
    }
  });
  it('the zone narrows and the marker speeds up across the round', () => {
    expect(pondWidth(0)).toBeCloseTo(R.widthStart);
    expect(pondWidth(DURATION)).toBeCloseTo(R.widthEnd);
    expect(pondSpeed(0)).toBeCloseTo(R.speedStart);
    expect(pondSpeed(DURATION)).toBeCloseTo(R.speedEnd);
  });
});

describe('stepPond', () => {
  it('sweeps the marker to the far end and back, staying on the bar', () => {
    let s = newPond(SEED);
    let max = 0, min = 1, turned = false;
    while (s.t < 6000) {
      s = stepPond(s, FRAME);
      max = Math.max(max, s.pos);
      min = Math.min(min, s.pos);
      if (s.dir === -1) turned = true;
      expect(s.pos).toBeGreaterThanOrEqual(0);
      expect(s.pos).toBeLessThanOrEqual(1);
    }
    expect(turned).toBe(true);
    expect(max).toBeGreaterThan(0.95);
    expect(min).toBeLessThan(0.1);
  });
  it('a fish bites after firstBiteMs, announced by a bite event', () => {
    let s = newPond(SEED);
    expect(zoneNow(s)).toBeNull();
    const ev: string[] = [];
    while (s.t < R.firstBiteMs + 40) { s = stepPond(s, FRAME); ev.push(...s.events.map((e) => e.type)); }
    expect(ev).toEqual(['bite']);
    expect(zoneNow(s)!.centre).toBe(pondZones(SEED)[0]);
  });
});

describe('pondInput', () => {
  const biting = (seed = SEED): PondState => runTo(newPond(seed), R.firstBiteMs + 20);
  const at = (s: PondState, pos: number): PondState => ({ ...s, pos });

  it('a cast in the zone catches the fish, then the next bites after reelMs at the next spot', () => {
    const s = biting();
    const z = zoneNow(s)!;
    const r = pondInput(at(s, z.centre + z.width / 2 - 0.001));
    expect(r.score).toBe(R.catchPoints);
    expect(r.events).toEqual([{ type: 'catch' }]);
    expect(zoneNow(r)).toBeNull();
    const later = runTo(r, r.t + R.reelMs + 20);
    expect(zoneNow(later)!.centre).toBe(pondZones(SEED)[1]);
  });
  it('a cast outside the zone costs a point (floored at 0) and locks Cast', () => {
    const s = biting();
    const z = zoneNow(s)!;
    const out = at(s, z.centre + z.width / 2 + 0.01);
    const r = pondInput(out);
    expect(r.score).toBe(0);
    expect(r.events).toEqual([{ type: 'miss' }]);
    expect(r.lockedUntil).toBe(s.t + R.lockMs);
    expect(pondInput({ ...out, score: 4 }).score).toBe(4 - R.missPenalty);
    // Locked: even a perfect cast does nothing until the lock ends.
    expect(pondInput(at(r, z.centre))).toEqual(at(r, z.centre));
    const free = runTo(r, r.t + R.lockMs + 10);
    expect(pondInput(at(free, zoneNow(free)!.centre)).score).toBe(1);
  });
  it('does nothing while no fish bites (before the first bite and while reeling)', () => {
    const s = newPond(SEED);
    expect(pondInput(s)).toBe(s);
    const b = biting();
    const caught = pondInput(at(b, zoneNow(b)!.centre));
    expect(pondInput(caught)).toBe(caught);
  });
});

describe('pond game flow', () => {
  it('is done at durationMs, and not before', () => {
    const almost = runTo(newPond(SEED), DURATION - 50);
    expect(almost.done).toBe(false);
    const end = runTo(almost, DURATION);
    expect(end.done).toBe(true);
    expect(end.t).toBeGreaterThanOrEqual(DURATION);
  });
  it('ignores casts and steps after done', () => {
    const s = runTo(newPond(SEED), DURATION);
    expect(pondInput(s)).toBe(s);
    expect(stepPond(s, 100).t).toBe(s.t);
  });
  it.each([NaN, -5])('a dt of %s changes nothing', (dt) => {
    const s = newPond(SEED);
    expect(stepPond(s, dt)).toEqual({ ...s, events: [] });
  });
  it('clamps a huge dt', () => {
    const s = stepPond(newPond(SEED), 1e9);
    expect(s.t).toBeGreaterThan(0);
    expect(s.t).toBeLessThan(1000);
    expect(s.done).toBe(false);
  });
  it('is deterministic: the same seed and the same casts give the same score', () => {
    expect(play(SEED, AVERAGE).score).toBe(play(SEED, AVERAGE).score);
  });
});

describe('pond tiers', () => {
  it.each(SEEDS.slice(0, 10))('seed %i: casting dead centre every time reaches tier 2', (seed) => {
    expect(play(seed, DEAD_CENTRE).score).toBeGreaterThanOrEqual(TIERS[1]);
  });
  it.each(SEEDS.slice(0, 10))('seed %i: an average player (one cast in eight misses) reaches tier 1 but not 2', (seed) => {
    const score = play(seed, AVERAGE).score;
    expect(score).toBeGreaterThanOrEqual(TIERS[0]);
    expect(score).toBeLessThan(TIERS[1]);
  });
  it('doing nothing scores 0', () => {
    expect(runTo(newPond(SEED), DURATION).score).toBe(0);
  });
});

describe('mash resistance', () => {
  function mash(seed: number, every: number): PondState {
    let s = newPond(seed);
    for (let k = 1; !s.done; k++) {
      s = runTo(s, k * every);
      s = pondInput(s);
    }
    return s;
  }
  it.each([3, 4, 5, 6, 8, 10, 12, 15])('casting at %i a second stays below tier 1 on 30 seeds', (perSec) => {
    const scores = SEEDS.map((seed) => mash(seed, 1000 / perSec).score);
    expect(Math.max(...scores)).toBeLessThan(TIERS[0]);
  });
});
