import { describe, expect, it } from 'vitest';
import { habitPose, poseFor } from './habits';
import { HABITS } from '../data';
import type { PetEntry } from '../core/types';

const keys = HABITS.map((h) => h.key);

function entry(over: { sleeping?: boolean; needs?: number; seed?: number; habit?: number } = {}): PetEntry {
  const n = over.needs ?? 100;
  return {
    pet: {
      id: 'abcdef0123456789', name: 'Pip', seed: over.seed ?? 0,
      genes: { speciesId: 1, formId: 1, patternId: 0, size: 'normal', traits: [0, 0], favFood: 0, hatedFood: 1, favGame: 0, fear: 0, habit: over.habit ?? 3, speech: 0, quirk: 0 },
      stats: { brawn: 1, speed: 1, wits: 1, charm: 1 }, stage: 'baby', bornAt: 0, coopAgeMs: 0, careScore: 0,
      origin: { coopId: 'c0ffee00', coopName: 'T', how: 'hatched' }, lineage: [],
    },
    life: { needs: { hunger: n, fun: n, energy: n }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: over.sleeping ?? false },
  };
}

describe('habitPose', () => {
  it('is pure', () => {
    for (const k of keys) expect(habitPose(k, 1234, 77, false)).toEqual(habitPose(k, 1234, 77, false));
  });

  it('a hop returns to dy 0', () => {
    const dys: number[] = [];
    for (let t = 0; t <= 2400; t += 10) dys.push(habitPose('hop', t, 0, false).dy);
    expect(Math.min(...dys)).toBe(-3);
    expect(dys[dys.length - 1]).toBe(0);
    expect(habitPose('hop', 600, 0, false).overlay).toBe('heart');
  });

  it('doze uses the sleep frame some of the time', () => {
    const frames = new Set<string>();
    for (let t = 0; t < 5000; t += 50) frames.add(habitPose('doze', t, 0, false).frame);
    expect(frames.has('sleep')).toBe(true);
    expect(habitPose('doze', 1000, 0, false).overlay).toBe('zzz');
    expect(habitPose('doze', 4000, 0, false).frame).not.toBe('sleep');
  });

  it('blinks with idle1 briefly', () => {
    expect(habitPose('sway', 3500, 0, false).frame).toBe('idle1');
    expect(habitPose('sway', 1000, 0, false).frame).toBe('idle0');
  });

  it('reduced motion zeroes movement', () => {
    for (const k of keys) {
      for (let i = 0; i < 50; i++) {
        const p = habitPose(k, i * 137, 421, true);
        expect(p.dx + 0).toBe(0);
        expect(p.dy + 0).toBe(0);
        expect(p.flip).toBe(false);
      }
    }
  });

  it('every habit moves when motion is allowed', () => {
    for (const k of ['hop', 'fidget', 'sway', 'spin', 'peek'] as const) {
      const moved = Array.from({ length: 400 }, (_, i) => habitPose(k, i * 25, 0, false))
        .some((p) => p.dx !== 0 || p.dy !== 0 || p.flip);
      expect(moved, k).toBe(true);
    }
  });
});

describe('poseFor', () => {
  it('a sleeping entry poses as sleep with zzz', () => {
    const p = poseFor(entry({ sleeping: true }), 1000, false);
    expect(p.frame).toBe('sleep');
    expect(p.overlay).toBe('zzz');
  });

  it('a sad mood poses as sad', () => {
    expect(poseFor(entry({ needs: 30 }), 1000, false).frame).toBe('sad');
    expect(poseFor(entry({ needs: 5 }), 1000, false).frame).toBe('sad');
  });

  it('two pets with different seeds are not in sync', () => {
    const a = entry({ seed: 0, habit: 1 });
    const b = entry({ seed: 1200, habit: 1 });
    const poses = (e: PetEntry) => Array.from({ length: 100 }, (_, i) => JSON.stringify(poseFor(e, i * 100, false)));
    expect(poses(a)).not.toEqual(poses(b));
  });
});
