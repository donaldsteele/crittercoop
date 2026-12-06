import { describe, expect, it } from 'vitest';
import { MOVES } from '../core/sharecode';
import type { SparBeat } from '../core/spar';
import { SPAR_EVENTS, SPAR_TRAIT_EFFECTS } from '../data';
import golden from '../../tests/fixtures/spar.v1.json';
import { beatText, friendCodeText, readText, refusalText, tellText } from './sparText';

const NAMES = { a: 'Pip', b: 'Mochi' };

/** Every key spar sim v1 can log, built from its tables. */
function allKeys(): string[] {
  const keys = ['reveal', 'clash.both-flinch', 'clash.flinch', 'finale.showoff', 'finale.tie-break', 'result.a-wins', 'result.b-wins'];
  keys.push(...SPAR_EVENTS.map((e) => `event.${e.key}`));
  keys.push('moment.fear', 'moment.brave-steady', 'moment.doze', 'moment.trip', 'moment.dramatic');
  for (const [k, e] of Object.entries(SPAR_TRAIT_EFFECTS)) {
    if (e.moveBonus || e.round1Bonus || e.afterLossBrawn) keys.push(`moment.${k}`);
  }
  for (const m of MOVES) {
    keys.push(`clash.same-${m}`);
    for (const n of MOVES) if (m !== n) keys.push(`clash.${m}-beats-${n}`);
  }
  keys.push('score.none', 'score.hit', 'score.even', 'score.luck', 'score.critical', 'score.standoff');
  return keys;
}

describe('sparText', () => {
  it('has copy for every key the v1 sim can log', () => {
    for (const key of allKeys()) {
      const beat: SparBeat = { kind: 'moment', round: 1, side: 'a', key, moves: ['pounce', 'trick'], points: [1, 0] };
      const text = beatText(beat, NAMES);
      expect(text, key).not.toBe('');
      expect(text, key).not.toContain(key);
      expect(text, key).not.toMatch(/undefined|\{/);
    }
  });

  it('names the right pet and uses the event text', () => {
    expect(beatText({ kind: 'moment', round: 1, side: 'b', key: 'moment.trip' }, NAMES)).toContain('Mochi');
    expect(beatText({ kind: 'result', round: 0, side: 'a', key: 'result.a-wins', points: [2, 1] }, NAMES)).toBe('Pip wins!');
    expect(beatText({ kind: 'event', round: 2, key: 'event.splash' }, NAMES)).toBe('Splash!');
  });

  it('gives copy for every beat in the golden fights', () => {
    for (const fight of golden as { result: { log: SparBeat[] } }[]) {
      for (const beat of fight.result.log) expect(beatText(beat, NAMES), beat.key).not.toBe('');
    }
  });

  it('words the refusals', () => {
    expect(refusalText('Pip', 'asleep')).toBe('Pip is asleep');
    expect(refusalText('Pip', 'tired')).toBe('Pip is too tired. Cook a treat in the Kitchen?');
    expect(refusalText('Pip', 'in-meadow')).toBe('Pip is resting in the Meadow');
    expect(refusalText('Pip', 'away')).toBe('Pip is away exploring');
    expect(refusalText('Pip', 'ran-away')).toBe('Pip ran away');
  });
});

describe('tellText and readText', () => {
  it('words each tell and read exactly', () => {
    expect(tellText('Pip', 'pounce')).toBe('Pip crouches low.');
    expect(tellText('Pip', 'guard')).toBe('Pip plants its feet.');
    expect(tellText('Pip', 'trick')).toBe('Pip has a sly look.');
    expect(readText('sharp')).toBe('Sharp read');
    expect(readText('fair')).toBe('Fair read');
    expect(readText('shaky')).toBe('Shaky read');
  });
});

describe('friendCodeText', () => {
  it('sends a Game night code to Game night, without the Update button', () => {
    expect(friendCodeText('game-night')).toEqual({ text: "That's a Game night code. Open Game night to use it.", newer: false });
  });
});
