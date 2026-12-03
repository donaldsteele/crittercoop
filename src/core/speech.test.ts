import { describe, expect, it } from 'vitest';
import { DRIFT_TRAITS } from '../data';
import { createRng } from './rng';
import { say, speechContextFor } from './speech';
import type { Genes, Needs, Pet, PetEntry } from './types';

function pet(speech: number, quirk = 1, traits: [number, number] = [0, 0]): Pet {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits, favFood: 3, hatedFood: 1,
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

describe('aloof and clingy speech', () => {
  const ALOOF = DRIFT_TRAITS.aloof.id;
  const CLINGY = DRIFT_TRAITS.clingy.id;
  const aloofLines = ['Oh. You again.', 'I was fine on my own, thanks.', 'Pip is busy. Being busy.'];
  const clingyLines = ["Don't go anywhere, okay?", 'Stay a bit longer? Please?', 'Pip missed you. So much.'];
  const seeds = Array.from({ length: 300 }, (_, i) => i);

  it('an aloof pet sometimes greets with an aloof line, in its speech style', () => {
    const shouty = seeds.map((s) => say(pet(3, 1, [ALOOF, 0]), 'greet', createRng(s)));
    const hits = shouty.filter((t) => aloofLines.some((l) => l.toUpperCase() === t));
    expect(hits.length).toBeGreaterThan(40);
    expect(hits.length).toBeLessThan(140);
    expect(new Set(hits).size).toBe(3);
    const plain = seeds.map((s) => say(pet(0, 1, [0, ALOOF]), 'idle', createRng(s)));
    expect(plain.some((t) => aloofLines.includes(t))).toBe(true);
    const both = seeds.map((s) => say(pet(0, 1, [CLINGY, ALOOF]), 'greet', createRng(s)));
    expect(both.some((t) => clingyLines.includes(t))).toBe(true);
    expect(both.some((t) => aloofLines.includes(t))).toBe(false); // the first such trait wins
  });
  it('only greet and idle use the trait lines', () => {
    for (const c of CONTEXTS.filter((x) => x !== 'greet' && x !== 'idle')) {
      for (const s of seeds) {
        expect([...aloofLines, ...clingyLines]).not.toContain(say(pet(0, 1, [ALOOF, CLINGY]), c, createRng(s)));
      }
    }
  });
  it('a pet without drift traits says exactly what it said before', () => {
    const got = Array.from({ length: 50 }, (_, i) => say(pet(1 + (i % 6), i % 9), i % 2 ? 'idle' : 'greet', createRng(i)));
    expect(got).toEqual(SNAPSHOT);
  });
});

// Taken from say() before aloof and clingy lines existed: pet(1 + (i % 6), i % 9), idle for odd i and greet for even, seed i.
const SNAPSHOT: string[] = [
  "Oh, hello, friend!",
  "i am watching your snack. politely…",
  "YOU CAME BACK. SPLENDID.",
  "…the floor is very floor-ish.",
  "Ahem. You came back. Splendid.",
  "Just Pip, being Pip. The floor is very floor-ish.",
  "You came back. Splendid!",
  "the floor is very floor-ish…",
  "YOU CAME BACK. SPLENDID.",
  "…is it snack time yet?",
  "Ahem. Pip is here. Hi hi.",
  "The floor is very floor-ish. Nice day for sitting.",
  "Oh, hello, friend!",
  "just pip, being pip…",
  "OH, HELLO, FRIEND.",
  "…nice day for sitting.",
  "Ahem. Oh, hello, friend.",
  "Counting: still too many to count. Just Pip, being Pip.",
  "Oh, hello, friend!",
  "is it snack time yet…",
  "HELLO THERE. I SAVED YOU A SPOT.",
  "…i wonder what clouds taste like.",
  "Ahem. Hello there. I saved you a spot.",
  "Do flowers always tickle? Just Pip, being Pip.",
  "Pip is here. Hi hi!",
  "pebble number twelve. lovely…",
  "OH, HELLO, FRIEND.",
  "…nice day for sitting.",
  "Ahem. Hello there. I saved you a spot.",
  "The floor is very floor-ish. Nice day for sitting.",
  "You came back. Splendid!",
  "just pip, being pip…",
  "PIP IS HERE. HI HI.",
  "…the floor is very floor-ish.",
  "Ahem. Pip is here. Hi hi.",
  "The floor is very floor-ish. I wonder what clouds taste like.",
  "Hello there. I saved you a spot!",
  "just pip, being pip…",
  "PIP IS HERE. HI HI.",
  "…i have a stash. do not ask where.",
  "Ahem. Oh, hello, friend.",
  "Ah. Ah. Ah-choo! Flowers. The floor is very floor-ish.",
  "Hello there. I saved you a spot!",
  "is it snack time yet…",
  "OH, HELLO, FRIEND.",
  "…is it snack time yet?",
  "Ahem. You came back. Splendid.",
  "Just Pip, being Pip. I wonder what clouds taste like.",
  "Oh, hello, friend!",
  "the floor is very floor-ish…",
];
