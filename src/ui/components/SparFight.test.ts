import { describe, expect, it } from 'vitest';
import type { SparBeat } from '../../core/spar';
import golden from '../../../tests/fixtures/spar.v1.json';
import { beatDurations } from './SparFight';

describe('beatDurations', () => {
  it('plays every round of the golden fights in 6 to 8 seconds', () => {
    for (const fight of golden as { result: { log: SparBeat[] } }[]) {
      const ms = beatDurations(fight.result.log);
      for (const round of [1, 2, 3]) {
        const total = fight.result.log.reduce((n, b, i) => n + (b.round === round ? ms[i]! : 0), 0);
        expect(total).toBeGreaterThanOrEqual(6000);
        expect(total).toBeLessThanOrEqual(8000);
      }
    }
  });

  it('squeezes a round with an event and moments to 8 seconds', () => {
    const log: SparBeat[] = [
      { kind: 'event', round: 1, key: 'event.splash' },
      { kind: 'reveal', round: 1, key: 'reveal', moves: ['pounce', 'trick'] },
      { kind: 'moment', round: 1, side: 'a', key: 'moment.fear' },
      { kind: 'moment', round: 1, side: 'b', key: 'moment.trip' },
      { kind: 'clash', round: 1, key: 'clash.both-flinch', moves: ['flinch', 'flinch'] },
      { kind: 'score', round: 1, key: 'score.none', points: [0, 0] },
    ];
    const total = beatDurations(log).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(8000);
    expect(total).toBeGreaterThan(7900);
  });
});

describe('beatDurations with a speed', () => {
  it('with speed 0.7 gives each beat ms / 0.7 (floored) and fits rounds in ROUND_MAX_MS / 0.7', () => {
    const log: SparBeat[] = [
      { kind: 'reveal', round: 1, key: 'reveal', moves: ['pounce', 'trick'] },
      { kind: 'score', round: 1, key: 'score.none', points: [0, 0] },
    ];
    const normal = beatDurations(log);
    const slow = beatDurations(log, 0.7);
    expect(beatDurations(log, 1)).toEqual(normal);
    slow.forEach((ms, i) => expect(ms).toBe(Math.floor(normal[i]! / 0.7)));
    for (const fight of golden as { result: { log: SparBeat[] } }[]) {
      const ms = beatDurations(fight.result.log, 0.7);
      for (const round of [1, 2, 3]) {
        const total = fight.result.log.reduce((n, b, i) => n + (b.round === round ? ms[i]! : 0), 0);
        expect(total).toBeLessThanOrEqual(Math.floor(8000 / 0.7));
        expect(total).toBeGreaterThan(6000);
      }
    }
  });
});
