import { describe, expect, it } from 'vitest';
import { createRng } from './rng';
import { say, speechContextFor } from './speech';
import type { Genes, Needs, Pet, PetEntry } from './types';

function pet(speech: number, quirk = 1): Pet {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 3, hatedFood: 1,
    favGame: 0, fear: 0, habit: 0, speech, quirk,
  };
  return {
    id: 'abcdef0123456789', name: 'Pip', seed: 1, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: 0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
}
const entryWith = (needs: Needs): PetEntry => ({
  pet: pet(1), life: { needs, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false },
});
const CONTEXTS = ['greet', 'idle', 'hungry', 'tired', 'bored', 'yum', 'love', 'yuck', 'full', 'happy', 'sleepy', 'awake', 'too-tired'] as const;

describe('say', () => {
  it('is deterministic, non-empty and fully substituted for every context, style and quirk', () => {
    for (let speech = 1; speech <= 6; speech++) {
      for (let quirk = 0; quirk <= 8; quirk++) {
        for (const c of CONTEXTS) {
          for (let seed = 0; seed < 20; seed++) {
            const a = say(pet(speech, quirk), c, createRng(seed));
            expect(a).toBe(say(pet(speech, quirk), c, createRng(seed)));
            expect(a.length).toBeGreaterThan(0);
            expect(a).not.toMatch(/[{}]/);
          }
        }
      }
    }
  });
  it('shouty is all caps', () => {
    for (let s = 0; s < 20; s++) {
      const t = say(pet(3), 'greet', createRng(s));
      expect(t).toBe(t.toUpperCase());
    }
  });
  it('sleepy is lowercase and ends with an ellipsis', () => {
    for (let s = 0; s < 20; s++) {
      const t = say(pet(2), 'hungry', createRng(s));
      expect(t).toBe(t.toLowerCase());
      expect(t.endsWith('…')).toBe(true);
    }
  });
  it('cheerful ends with !, soft starts with …, formal starts with Ahem.', () => {
    expect(say(pet(1), 'greet', createRng(1)).endsWith('!')).toBe(true);
    expect(say(pet(4), 'greet', createRng(1)).startsWith('…')).toBe(true);
    expect(say(pet(5), 'greet', createRng(1)).startsWith('Ahem. ')).toBe(true);
  });
  it('chatty is longer than the plain line', () => {
    expect(say(pet(6), 'greet', createRng(1)).split(/(?<=[.!?…])\s/).length).toBeGreaterThan(1);
  });
});

describe('speechContextFor', () => {
  it('lowest need under 30 picks the context', () => {
    expect(speechContextFor(entryWith({ hunger: 20, fun: 80, energy: 80 }))).toBe('hungry');
    expect(speechContextFor(entryWith({ hunger: 80, fun: 20, energy: 80 }))).toBe('bored');
    expect(speechContextFor(entryWith({ hunger: 80, fun: 80, energy: 20 }))).toBe('tired');
    expect(speechContextFor(entryWith({ hunger: 50, fun: 50, energy: 50 }))).toBe('idle');
  });
});
