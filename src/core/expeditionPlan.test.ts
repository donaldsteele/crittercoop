import { describe, expect, it } from 'vitest';
import { BOND_LINES, DECOR_FIND_LINE, ENCOUNTERS, FEARS, FEAR_LINES, HOME_LINES, PLACES, PLACE_TUNING, SEASON_FIND_LINE, TUNING, decorOfPlace, fillStory, getSeason, getTrinketPerk, withArticle } from '../data';
import { TEAM_LINES } from '../data';
import { testEnv } from './env';
import { resolveExpedition, revealedSteps, timeLeft } from './expedition';
import type { ExpeditionInput } from './expedition';
import { decideDue, decideEncounter, decorFind, finishExpedition, foodTable, openEncounter, planExpedition, seasonFind, trinketPool } from './expeditionPlan';
import { createRng } from './rng';
import type { PlanInput } from './expeditionPlan';
import { settleReturns } from './expeditionOps';
import { migrate } from '../store/save';
import { rollPet } from './generate';
import { hash32 } from './hash';
import type { Choice, CoopState, Expedition, Pet, Stats } from './types';

const WOODS = 1;
const PEAKS = 3;
const FEAR_BUGS = 7; // a Mossy Woods hazard (beetle-swarm)
const FEAR_WATER = 5; // a Sunken Shore hazard only
const BRAVE = 3;
const ENERGETIC = 12; // +10 speed
const GREEDY = 1; // two foods a win
const SHY = 4;
const DRAMATIC = 5;
const NEUTRAL: [number, number] = [SHY, DRAMATIC];
const DAY = 86_400_000;
const T0 = 1_000_000;

function pet(o: { stats?: Stats; traits?: [number, number]; fear?: number } = {}): Pet {
  const base = rollPet({
    id: 'abcdef0123456789', speciesId: 1, seed: 7, now: 0, name: 'Pip',
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' },
  });
  return {
    ...base,
    stats: o.stats ?? { brawn: 25, speed: 25, wits: 25, charm: 25 },
    genes: { ...base.genes, traits: o.traits ?? NEUTRAL, fear: o.fear ?? FEAR_WATER },
  };
}
const flat = (n: number): Stats => ({ brawn: n, speed: n, wits: n, charm: n });
const oldInput = (p: Pet, placeId: number, seed: number, canFindEgg = true): ExpeditionInput =>
  ({ id: 'abcdef012345', placeId, pet: p, startedAt: T0, seed, canFindEgg });
const input = (p: Pet, placeId: number, seed: number, bond = 0, canFindEgg = true): PlanInput =>
  ({ ...oldInput(p, placeId, seed, canFindEgg), bond });
const seeds = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const encs = (e: Expedition) => e.encounters!;
const name = { name: 'Pip' };
/** A finished trip without the v0.18.0 decor find: `loot.decorId` and its find step, the one just before home (as decorPins). */
function withoutDecor(exp: Expedition): Expedition {
  if (exp.loot.decorId === undefined) return exp;
  const { decorId: _d, ...loot } = exp.loot;
  return { ...exp, loot, steps: [...exp.steps.slice(0, -2), exp.steps.at(-1)!] };
}

/** When a pet scared at `at` gets home, as ms after startedAt. */
const scaredEnd = (e: Expedition, at: number): number => at + Math.round(TUNING.expFearReturnFrac * (e.endsAt - e.startedAt - at));
/**
 * A seed whose plan has a fear encounter, with its index: by default one that isn't the last encounter, or with
 * `last`, one that is the last encounter and whose window is cut short by the scared return.
 */
function fearTrip(p: Pet, bond = 0, last = false): { exp: Expedition; i: number } {
  for (const s of seeds(5000)) {
    const exp = planExpedition(input(p, WOODS, s, bond));
    const i = encs(exp).findIndex((e) => e.fear);
    if (i < 0) continue;
    const isLast = i === encs(exp).length - 1;
    if (!last && !isLast && encs(exp)[i]!.closesAt < scaredEnd(exp, encs(exp)[i]!.at)) return { exp, i };
    const nextAt = exp.steps[exp.steps.findIndex((st) => st.at === encs(exp)[i]!.at) + 1]!.at;
    if (last && isLast && scaredEnd(exp, encs(exp)[i]!.at) < nextAt && encs(exp)[i]!.closesAt === scaredEnd(exp, encs(exp)[i]!.at)) return { exp, i };
  }
  throw new Error('no fear trip');
}

describe('planExpedition', () => {
  it('is deterministic', () => {
    for (const s of seeds(20)) expect(planExpedition(input(pet(), WOODS, s))).toEqual(planExpedition(input(pet(), WOODS, s)));
  });

  it('plans every encounter, never truncating at a fear, at the full duration', () => {
    const p = pet({ fear: FEAR_BUGS });
    let fears = 0;
    for (const s of seeds(500)) {
      const e = planExpedition(input(p, WOODS, s));
      expect(encs(e)).toHaveLength(PLACE_TUNING['mossy-woods'].encounters);
      expect(e.endsAt - e.startedAt).toBe(PLACE_TUNING['mossy-woods'].durationMs);
      expect(e.fearHit).toBe(false);
      expect(e.loot.foods).toEqual({});
      expect(e.steps.at(-1)!.kind).toBe('home');
      fears += encs(e).filter((x) => x.fear).length;
    }
    expect(fears).toBeGreaterThan(0);
  });

  it('each encounter has its roll from its own stream, its stat first in options, and a window up to the next step', () => {
    for (const s of seeds(100)) {
      const e = planExpedition(input(pet({ fear: FEAR_BUGS }), PEAKS, s));
      const dur = e.endsAt - e.startedAt;
      for (const enc of encs(e)) {
        expect(enc.roll).toBeGreaterThanOrEqual(0);
        expect(enc.roll).toBeLessThanOrEqual(TUNING.expStatRoll);
        expect(enc.options[0]).toBe(enc.stat);
        expect(enc.options[1]).not.toBe(enc.stat);
        expect(enc.statScore).toBe(25);
        expect(ENCOUNTERS['cloud-peaks'].find((d) => d.key === enc.encId)!.stat).toBe(enc.stat);
        const k = e.steps.findIndex((st) => st.at === enc.at);
        expect(e.steps[k]!.kind).toBe('encounter');
        expect(enc.closesAt).toBe(e.steps[k + 1]!.at);
        expect(enc.closesAt).toBeLessThanOrEqual(dur);
        expect(enc.chosen).toBeUndefined();
        expect(enc.result).toBeUndefined();
      }
    }
  });

  it('a fear window closes at the next step or the scared return, whichever is first', () => {
    let fears = 0;
    for (const s of seeds(300)) {
      const e = planExpedition(input(pet({ fear: FEAR_BUGS }), WOODS, s));
      for (const enc of encs(e)) {
        if (!enc.fear) continue;
        fears++;
        const next = e.steps[e.steps.findIndex((st) => st.at === enc.at) + 1]!.at;
        expect(enc.closesAt).toBe(Math.min(next, scaredEnd(e, enc.at)));
      }
    }
    expect(fears).toBeGreaterThan(0);
  });

  it('snapshots what deciding needs: stat plus trait bonus, the name, the fear and extra food', () => {
    const p = pet({ fear: FEAR_BUGS, traits: [ENERGETIC, GREEDY], stats: { brawn: 1, speed: 2, wits: 3, charm: 4 } });
    const e = planExpedition(input(p, WOODS, 3));
    for (const enc of encs(e)) expect(enc.statScore).toBe(p.stats[enc.stat] + (enc.stat === 'speed' ? 10 : 0));
    expect(e.petAtStart).toEqual({ name: 'Pip', fear: 'bugs', fearName: 'Bugs', extraFood: true });
  });

  it('a brave pet never has a fear encounter', () => {
    const p = pet({ fear: FEAR_BUGS, traits: [BRAVE, SHY] });
    expect(seeds(500).some((s) => encs(planExpedition(input(p, WOODS, s))).some((x) => x.fear))).toBe(false);
  });

  it('snapshots the Bond value at the start', () => {
    expect(planExpedition(input(pet(), WOODS, 1, 60)).bondAtStart).toBe(60);
  });
});

describe('Bond story line', () => {
  const lines = (e: Expedition): string[] => e.steps.filter((st) => st.kind === 'aside').map((st) => st.text);
  const bondTexts = BOND_LINES.map((l) => fillStory(l.text, { name: 'Pip', place: 'Mossy Woods' }));
  const isBond = (t: string): boolean => bondTexts.includes(t);

  it('a Bond-60 pet has exactly one Bond line, a Bond-0 pet none', () => {
    for (const s of seeds(100)) {
      expect(lines(planExpedition(input(pet(), WOODS, s, 60))).filter(isBond)).toHaveLength(1);
      expect(lines(planExpedition(input(pet(), WOODS, s, 0))).filter(isBond)).toHaveLength(0);
    }
  });

  it('starts at Close (25) and never lands after the home step', () => {
    for (const s of seeds(100)) {
      expect(lines(planExpedition(input(pet(), WOODS, s, 24))).filter(isBond)).toHaveLength(0);
      const e = planExpedition(input(pet(), WOODS, s, 25));
      expect(lines(e).filter(isBond)).toHaveLength(1);
      expect(e.steps.at(-1)!.kind).toBe('home');
      expect(e.steps.map((st) => st.at)).toEqual([...e.steps.map((st) => st.at)].sort((a, b) => a - b));
    }
  });

  it('leaves the encounters and finds as they are for a pet with no Bond', () => {
    for (const s of seeds(50)) {
      const a = planExpedition(input(pet(), WOODS, s, 0));
      const b = planExpedition(input(pet(), WOODS, s, 60));
      expect(encs(b).map((x) => [x.encId, x.roll, x.options])).toEqual(encs(a).map((x) => [x.encId, x.roll, x.options]));
      expect(b.loot).toEqual(a.loot);
      expect(b.steps.filter((st) => !isBond(st.text) && st.kind !== 'encounter').map((st) => st.text))
        .toEqual(a.steps.filter((st) => st.kind !== 'encounter').map((st) => st.text));
    }
  });
});

describe('openEncounter', () => {
  it('is the undecided encounter whose window holds now', () => {
    const e = planExpedition(input(pet(), PEAKS, 3));
    const first = encs(e)[0]!;
    expect(openEncounter(e, T0)).toBeUndefined();
    expect(openEncounter(e, T0 + first.at)).toBe(0);
    expect(openEncounter(e, T0 + first.closesAt - 1)).toBe(0);
    expect(openEncounter(e, T0 + first.closesAt)).not.toBe(0);
    const decided = decideEncounter(e, 0, undefined);
    expect(openEncounter(decided, T0 + first.at)).toBeUndefined();
  });
});

describe('decideEncounter and decideDue', () => {
  it('settling late equals settling on time', () => {
    const p = pet({ fear: FEAR_BUGS });
    for (const placeId of [WOODS, PEAKS]) {
      for (const s of seeds(200)) {
        const e = planExpedition(input(p, placeId, s, 40));
        for (const enc of encs(e)) {
          const at = T0 + enc.closesAt;
          expect(decideDue(e, at + 3 * DAY)).toEqual(decideDue(decideDue(e, at), at + 3 * DAY));
        }
        const end = decideDue(e, e.endsAt);
        expect(decideDue(e, e.endsAt + 3 * DAY)).toEqual(end);
        expect(encs(end).every((x) => x.result !== undefined)).toBe(true);
      }
    }
  });

  it('decides only closed windows, and leaves the trip untouched when nothing is due', () => {
    const e = planExpedition(input(pet(), PEAKS, 9));
    expect(decideDue(e, T0 + encs(e)[0]!.closesAt - 1)).toBe(e);
    const one = decideDue(e, T0 + encs(e)[0]!.closesAt);
    expect(encs(one)[0]!.result).toBeDefined();
    expect(encs(one)[1]!.result).toBeUndefined();
  });

  it('a match choice beats the same roll unanswered whenever the unanswered score is within 10 of the difficulty', () => {
    const p = pet({ stats: flat(25) });
    let checked = 0;
    for (const placeId of [WOODS, PEAKS]) {
      const diff = PLACE_TUNING[PLACES.find((x) => x.id === placeId)!.key].difficulty;
      for (const s of seeds(300)) {
        const e = planExpedition(input(p, placeId, s));
        encs(e).forEach((enc, i) => {
          if (enc.fear) return;
          const score = p.stats[enc.stat] + enc.roll;
          const none = encs(decideEncounter(e, i, undefined))[i]!.result;
          const match = encs(decideEncounter(e, i, { kind: 'stat', stat: enc.stat }))[i]!.result;
          if (score >= diff - 10 && score < diff) {
            checked++;
            expect(none).toBe('lose');
            expect(match).toBe('win');
          }
        });
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  /** The first non-fear encounter of a Woods plan, and a pet whose score on it is `diff - gap` unanswered. */
  function atGap(gap: number, bond = 0) {
    const diff = PLACE_TUNING['mossy-woods'].difficulty;
    for (const s of seeds(200)) {
      const probe = planExpedition(input(pet(), WOODS, s, bond));
      const i = encs(probe).findIndex((x) => !x.fear && diff - gap - x.roll >= 0 && diff - gap - x.roll <= 100);
      if (i < 0) continue;
      const enc = encs(probe)[i]!;
      // Stats don't change the plan stream, so the same seed plans the same encounters for this pet.
      const p = pet({ stats: { ...flat(0), [enc.stat]: diff - gap - enc.roll } as Stats });
      const e = planExpedition(input(p, WOODS, s, bond));
      expect(encs(e)[i]!.statScore).toBe(diff - gap - enc.roll);
      return { e, i, p, enc };
    }
    throw new Error('no encounter');
  }
  const resultOf = (e: Expedition, i: number) => encs(e)[i]!.result;

  it('the treat bonus is 15, the other stat 3, comfort 0', () => {
    const at15 = atGap(15);
    expect(resultOf(decideEncounter(at15.e, at15.i, undefined), at15.i)).toBe('lose');
    expect(resultOf(decideEncounter(at15.e, at15.i, { kind: 'treat', dishId: 1 }), at15.i)).toBe('win');
    const at16 = atGap(16);
    expect(resultOf(decideEncounter(at16.e, at16.i, { kind: 'treat', dishId: 1 }), at16.i)).toBe('lose');
    const at3 = atGap(3);
    const other = at3.enc.options[1];
    expect(resultOf(decideEncounter(at3.e, at3.i, { kind: 'stat', stat: other }), at3.i)).toBe('win');
    expect(resultOf(decideEncounter(at3.e, at3.i, { kind: 'comfort' }), at3.i)).toBe('lose');
    const at4 = atGap(4);
    expect(resultOf(decideEncounter(at4.e, at4.i, { kind: 'stat', stat: at4.enc.options[1] }), at4.i)).toBe('lose');
  });

  it('uses the difficulty snapshotted at the start, not the live tuning', () => {
    const e = planExpedition(input(pet(), WOODS, 4));
    expect(e.difficultyAtStart).toBe(PLACE_TUNING['mossy-woods'].difficulty);
    const i = encs(e).findIndex((x) => !x.fear);
    expect(resultOf(decideEncounter({ ...e, difficultyAtStart: 0 }, i, undefined), i)).toBe('win');
    expect(resultOf(decideEncounter({ ...e, difficultyAtStart: 1000 }, i, undefined), i)).toBe('lose');
  });

  it('Bond 100 adds 5, from the snapshot taken at the start', () => {
    const at5 = atGap(5, 100);
    expect(resultOf(decideEncounter(at5.e, at5.i, undefined), at5.i)).toBe('win');
    expect(resultOf(decideEncounter({ ...at5.e, bondAtStart: 0 }, at5.i, undefined), at5.i)).toBe('lose');
    const at6 = atGap(6, 100);
    expect(resultOf(decideEncounter(at6.e, at6.i, undefined), at6.i)).toBe('lose');
  });

  it('a win adds food from the encounter stream and rewrites the step; a choice adds a prefix', () => {
    const p = pet({ stats: flat(100) });
    const e = planExpedition(input(p, WOODS, 4));
    const i = encs(e).findIndex((x) => !x.fear);
    const enc = encs(e)[i]!;
    const def = ENCOUNTERS['mossy-woods'].find((d) => d.key === enc.encId)!;
    const won = decideEncounter(e, i, undefined);
    expect(resultOf(won, i)).toBe('win');
    expect(Object.values(won.loot.foods).reduce((a, b) => a + b, 0)).toBe(1);
    const step = won.steps.find((st) => st.at === enc.at)!;
    expect(step).toEqual({ at: enc.at, kind: 'win', text: fillStory(def.win, { ...name, place: 'Mossy Woods', fear: FEARS.find((f) => f.id === FEAR_WATER)!.name }) });
    const cheered = decideEncounter(e, i, { kind: 'stat', stat: enc.stat });
    expect(encs(cheered)[i]!.chosen).toEqual({ kind: 'stat', stat: enc.stat });
    const textWith = (c: Parameters<typeof decideEncounter>[2]): string => decideEncounter(e, i, c).steps.find((st) => st.at === enc.at)!.text;
    expect(textWith({ kind: 'stat', stat: 'speed' })).toMatch(/^You said dash: Pip /);
    expect(textWith({ kind: 'stat', stat: 'brawn' })).toMatch(/^You said push: Pip /);
    expect(textWith({ kind: 'stat', stat: 'wits' })).toMatch(/^You said think: Pip /);
    expect(textWith({ kind: 'stat', stat: 'charm' })).toMatch(/^You cheered: Pip /);
    expect(textWith({ kind: 'treat', dishId: 1 })).toMatch(/^You tossed a treat: Pip /);
    expect(textWith({ kind: 'comfort' })).toMatch(/^You comforted Pip: Pip /);
    // The food doesn't depend on the choice.
    expect(cheered.loot).toEqual(won.loot);
    // Deciding twice changes nothing.
    expect(decideEncounter(won, i, { kind: 'stat', stat: enc.stat })).toBe(won);
  });

  it('scared at a fear: endsAt shrinks, no finds, later encounters dropped, and the last step is home', () => {
    const p = pet({ fear: FEAR_BUGS, stats: flat(100) });
    const { exp, i } = fearTrip(p);
    const enc = encs(exp)[i]!;
    const withFinds = { ...exp, loot: { ...exp.loot, eggSpeciesId: 1, trinketId: 1 } };
    const out = decideEncounter(withFinds, i, undefined);
    const dur = exp.endsAt - exp.startedAt;
    const short = enc.at + Math.round(TUNING.expFearReturnFrac * (dur - enc.at));
    expect(resultOf(out, i)).toBe('scared');
    expect(out.fearHit).toBe(true);
    expect(out.endsAt).toBe(exp.startedAt + short);
    expect(out.loot.eggSpeciesId).toBeUndefined();
    expect(out.loot.trinketId).toBeUndefined();
    expect(out.steps.some((st) => st.kind === 'find')).toBe(false);
    expect(out.steps.at(-1)!.kind).toBe('home');
    expect(out.steps.at(-1)!.at).toBe(short);
    expect(HOME_LINES.early.map((l) => fillStory(l, { ...name, place: 'Mossy Woods', fear: 'bugs' }))).toContain(out.steps.at(-1)!.text);
    expect(out.steps.find((st) => st.at === enc.at)).toEqual({ at: enc.at, kind: 'fear', text: fillStory(FEAR_LINES.bugs!, name) });
    expect(encs(out)).toHaveLength(i + 1);
    // Later windows are gone, so nothing more is decided or opened.
    expect(decideDue(out, out.endsAt + DAY)).toEqual(out);
    expect(openEncounter(out, exp.startedAt + exp.steps.at(-2)!.at)).toBeUndefined();
    // revealedSteps and timeLeft read the shortened trip.
    expect(timeLeft(out, exp.startedAt + enc.at)).toBe(short - enc.at);
    expect(revealedSteps(out, exp.endsAt).at(-1)!.kind).toBe('home');
  });

  it('a stat or treat choice at a fear does not help: only comfort does', () => {
    const p = pet({ fear: FEAR_BUGS });
    const { exp, i } = fearTrip(p);
    expect(resultOf(decideEncounter(exp, i, { kind: 'treat', dishId: 1 }), i)).toBe('scared');
  });

  it('with Bond 100 comfort always succeeds; with Bond 0 it sometimes fails', () => {
    const p = pet({ fear: FEAR_BUGS });
    let tried = 0;
    let failed0 = 0;
    for (const s of seeds(1500)) {
      const e = planExpedition(input(p, WOODS, s, 100));
      encs(e).forEach((enc, i) => {
        if (!enc.fear) return;
        tried++;
        const out = decideEncounter(e, i, { kind: 'comfort' });
        expect(['win', 'lose']).toContain(resultOf(out, i));
        expect(out.steps.find((st) => st.at === enc.at)!.text).toMatch(/^You comforted Pip: /);
        if (resultOf(decideEncounter({ ...e, bondAtStart: 0 }, i, { kind: 'comfort' }), i) === 'scared') failed0++;
      });
    }
    expect(tried).toBeGreaterThan(100);
    expect(failed0).toBeGreaterThan(tried * 0.3);
    expect(failed0).toBeLessThan(tried * 0.7);
  });
});

describe('finishExpedition', () => {
  it('adds a consolation food when no encounter won, and none when one did or the pet was scared', () => {
    const weak = pet({ stats: flat(0) });
    const lost = seeds(200).map((s) => decideDue(planExpedition(input(weak, WOODS, s)), Infinity))
      .find((e) => encs(e).every((x) => x.result === 'lose'))!;
    expect(lost).toBeDefined();
    const done = finishExpedition(lost);
    expect(Object.values(done.loot.foods).reduce((a, b) => a + b, 0)).toBe(1);
    expect(done.steps.at(-2)!.kind).toBe('find');
    expect(done.steps.at(-1)!.kind).toBe('home');
    expect(finishExpedition(lost)).toEqual(done);

    const strong = pet({ stats: flat(100) });
    const won = decideDue(planExpedition(input(strong, WOODS, 2)), Infinity);
    expect(finishExpedition(won)).toEqual(won);

    const scaredPet = pet({ fear: FEAR_BUGS, stats: flat(0) });
    const scared = decideDue(fearTrip(scaredPet).exp, Infinity);
    expect(scared.fearHit).toBe(true);
    expect(finishExpedition(scared)).toEqual(scared);
  });
});

describe('odds unchanged', () => {
  it('the unanswered per-encounter win rate over non-fear encounters is within 2 points of resolveExpedition', () => {
    for (const [placeId, stats] of [[WOODS, flat(25)], [PEAKS, flat(30)]] as const) {
      const p = pet({ fear: FEAR_BUGS, stats });
      let oldWin = 0;
      let oldAll = 0;
      let newWin = 0;
      let newAll = 0;
      for (const s of seeds(2000)) {
        const old = resolveExpedition(oldInput(p, placeId, s));
        oldWin += old.steps.filter((st) => st.kind === 'win').length;
        oldAll += old.steps.filter((st) => st.kind === 'win' || st.kind === 'lose').length;
        const fresh = planExpedition(input(p, placeId, s));
        // Decide each non-fear encounter on its own, so a scare never hides the ones after it.
        encs(fresh).forEach((enc, i) => {
          if (enc.fear) return;
          newAll++;
          if (encs(decideEncounter(fresh, i, undefined))[i]!.result === 'win') newWin++;
        });
      }
      expect(Math.abs(newWin / newAll - oldWin / oldAll)).toBeLessThan(0.02);
    }
  });
});

describe('settleReturns', () => {
  function coopWith(p: Pet, away: Expedition): CoopState {
    return {
      coopId: 'c0ffee00', coopName: 'Test', createdAt: 0, pets: {
        [p.id]: { pet: p, life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false, away } },
      },
      eggs: [], adoptedEggIds: [], registry: {}, inventory: {}, lastTreatDay: 0, settings: { muted: false }, reports: [],
    };
  }
  const p12 = { ...pet({ fear: FEAR_BUGS }), id: 'abcdef012345' };

  it('a v0.6.0 trip with no encounters settles exactly as resolveExpedition planned it', () => {
    for (const s of seeds(40)) {
      const exp = resolveExpedition(oldInput(p12, WOODS, s));
      const { coop } = settleReturns(coopWith(p12, exp), exp.endsAt, testEnv(exp.endsAt));
      expect(coop.reports!.at(-1)).toEqual({ ...exp, petId: p12.id, petName: 'Pip', seen: false });
    }
  });

  const asSave = (coop: CoopState) => ({ schema: 1, revision: 0, savedAt: 0, coop: JSON.parse(JSON.stringify(coop)) });

  it('decides due windows on a trip still in flight, and settles a scared trip at its shortened end', () => {
    const { exp, i } = fearTrip(p12);
    const closes = exp.startedAt + encs(exp)[i]!.closesAt;
    const short = exp.startedAt + scaredEnd(exp, encs(exp)[i]!.at);
    expect(closes).toBeLessThan(short);
    const mid = settleReturns(coopWith(p12, exp), closes, testEnv(closes));
    expect(mid.events).toEqual([]);
    const away = mid.coop.pets[p12.id]!.life.away!;
    expect(away).toEqual(decideDue(exp, closes));
    expect(encs(away)[i]!.result).toBe('scared');
    expect(away.endsAt).toBe(short);
    expect(() => migrate(asSave(mid.coop))).not.toThrow();
    const home = settleReturns(mid.coop, short, testEnv(short));
    expect(home.events).toEqual([{ type: 'returned', petId: p12.id, reportId: exp.id, kind: 'explore' }]);
    expect(home.coop.pets[p12.id]!.life.lastCareAt).toBe(short);
  });

  it('an unanswered fear as the last encounter sends the pet home at the shortened time, not the full trip end', () => {
    const { exp, i } = fearTrip(p12, 0, true);
    const short = exp.startedAt + scaredEnd(exp, encs(exp)[i]!.at);
    expect(exp.startedAt + encs(exp)[i]!.closesAt).toBe(short);
    expect(short).toBeLessThan(exp.endsAt);
    expect(settleReturns(coopWith(p12, exp), short - 1, testEnv(short - 1)).events).toEqual([]);
    const r = settleReturns(coopWith(p12, exp), short, testEnv(short));
    expect(r.events).toEqual([{ type: 'returned', petId: p12.id, reportId: exp.id, kind: 'explore' }]);
    const life = r.coop.pets[p12.id]!.life;
    expect(life.away).toBeUndefined();
    expect(life.lastCareAt).toBe(short);
    const report = r.coop.reports!.at(-1)!;
    expect(report.endsAt).toBe(short);
    expect(report.fearHit).toBe(true);
    expect(encs(report)[i]!.result).toBe('scared');
    expect(() => migrate(asSave(r.coop))).not.toThrow();
  });

  it('outcomes and text use the start-of-trip snapshot, even if the pet is renamed, grows or drifts mid-trip', () => {
    for (const s of seeds(30)) {
      const exp = planExpedition(input(p12, PEAKS, s));
      const first = exp.startedAt + encs(exp)[0]!.closesAt;
      const mid = settleReturns(coopWith(p12, exp), first, testEnv(first)).coop;
      // The live pet changes after the first decision: new name, stats and traits.
      const e = mid.pets[p12.id]!;
      const changed: Pet = { ...e.pet, name: 'Rover', stats: flat(100), genes: { ...e.pet.genes, traits: [ENERGETIC, GREEDY] } };
      const later = { ...mid, pets: { [p12.id]: { ...e, pet: changed } } };
      const end = exp.endsAt + DAY;
      const report = settleReturns(later, end, testEnv(end)).coop.reports!.at(-1)!;
      const unchanged = settleReturns(coopWith(p12, exp), end, testEnv(end)).coop.reports!.at(-1)!;
      expect({ ...report, petName: 'Pip' }).toEqual(unchanged);
      expect(report.steps.some((st) => st.text.includes('Rover'))).toBe(false);
    }
  });

  it('a new trip settles with every encounter decided and its finish applied', () => {
    for (const s of seeds(20)) {
      const exp = planExpedition(input(p12, PEAKS, s));
      const { coop } = settleReturns(coopWith(p12, exp), exp.endsAt + DAY, testEnv(exp.endsAt + DAY));
      const report = coop.reports!.at(-1)!;
      const expected = finishExpedition(decideDue(exp, exp.endsAt + DAY));
      expect(report).toEqual({ ...expected, petId: p12.id, petName: 'Pip', seen: false });
      expect(report.encounters!.every((x) => x.result !== undefined)).toBe(true);
      const total = Object.values(report.loot.foods).reduce((a, b) => a + b, 0);
      expect(Object.values(coop.inventory).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

describe('trinket perks on trips', () => {
  const perk = (id: number) => getTrinketPerk(id)!.effect;
  const withPerk = (p: Pet, seed: number, id?: number): PlanInput => ({ ...input(p, WOODS, seed), ...(id === undefined ? {} : { perk: perk(id) }) });

  it('no perk, or an empty one, plans the identical trip for 50 seeds', () => {
    for (const s of seeds(50)) {
      const plain = planExpedition(input(pet(), WOODS, s));
      expect(planExpedition({ ...input(pet(), WOODS, s), perk: {} })).toEqual(plain);
      expect(planExpedition({ ...input(pet(), WOODS, s), perk: undefined })).toEqual(plain);
    }
  });

  it('Owl Feather adds 8 to wits encounters only', () => {
    let wits = 0;
    for (const s of seeds(30)) {
      const a = encs(planExpedition(withPerk(pet(), s)));
      const b = encs(planExpedition(withPerk(pet(), s, 4)));
      a.forEach((e, i) => {
        expect(b[i]!.statScore).toBe(e.statScore + (e.stat === 'wits' ? 8 : 0));
        if (e.stat === 'wits') wits++;
      });
    }
    expect(wits).toBeGreaterThan(0);
  });

  it('Clover Charm adds 4 to every encounter', () => {
    for (const s of seeds(20)) {
      const a = encs(planExpedition(withPerk(pet(), s)));
      const b = encs(planExpedition(withPerk(pet(), s, 2)));
      a.forEach((e, i) => expect(b[i]!.statScore).toBe(e.statScore + 4));
    }
  });

  it('Spiral Shell sets extraFood', () => {
    expect(planExpedition(withPerk(pet(), 1)).petAtStart!.extraFood).toBe(false);
    expect(planExpedition(withPerk(pet(), 1, 14)).petAtStart!.extraFood).toBe(true);
    expect(planExpedition(withPerk(pet({ traits: [GREEDY, SHY] }), 1)).petAtStart!.extraFood).toBe(true);
  });

  it('Old Lantern finds more trinkets and Message Bottle more eggs over 2000 seeds', () => {
    const count = (id: number | undefined, key: 'trinketId' | 'eggSpeciesId'): number =>
      seeds(2000).filter((s) => planExpedition(withPerk(pet(), s, id)).loot[key] !== undefined).length;
    expect(count(8, 'trinketId')).toBeGreaterThan(count(undefined, 'trinketId'));
    expect(count(16, 'eggSpeciesId')).toBeGreaterThan(count(undefined, 'eggSpeciesId'));
  });

  it('a perk does not shift the other draws: same encounters and steps', () => {
    for (const s of seeds(20)) {
      const a = planExpedition(withPerk(pet(), s));
      const b = planExpedition(withPerk(pet(), s, 8));
      expect(encs(b).map((e) => [e.encId, e.options, e.roll])).toEqual(encs(a).map((e) => [e.encId, e.options, e.roll]));
    }
  });

  it('the trip carries everything: decisions read only the trip, never the perk', () => {
    const exp = planExpedition(withPerk(pet(), 3, 2));
    const same = JSON.parse(JSON.stringify(exp)) as Expedition;
    for (let i = 0; i < encs(exp).length; i++) {
      expect(decideEncounter(same, i, undefined)).toEqual(decideEncounter(exp, i, undefined));
    }
    expect(finishExpedition(decideDue(same, T0 + DAY))).toEqual(finishExpedition(decideDue(exp, T0 + DAY)));
  });
});

describe('team trips', () => {
  const FRIEND_COOP = 'feedbeef';
  function friendPet(o: { stats?: Stats; traits?: [number, number]; fear?: number } = {}): Pet {
    const base = rollPet({
      id: '0123456789ab', speciesId: 2, seed: 9, now: 0, name: 'Biscuit',
      origin: { coopId: FRIEND_COOP, coopName: 'Far Farm', how: 'hatched' },
    });
    return {
      ...base,
      stats: o.stats ?? flat(25),
      genes: { ...base.genes, traits: o.traits ?? NEUTRAL, fear: o.fear ?? FEAR_WATER },
    };
  }
  const team = (p: Pet, placeId: number, seed: number, f: Pet, bond = 0): PlanInput =>
    ({ ...input(p, placeId, seed, bond), friend: { pet: f, coopId: FRIEND_COOP, coopName: 'Far Farm' } });
  const vars = { name: 'Pip', friend: 'Biscuit', place: 'Mossy Woods' };
  const teamAsides = TEAM_LINES.filter((l) => l.kind === 'aside').map((l) => fillStory(l.text, vars));
  const teamHomes = TEAM_LINES.filter((l) => l.kind === 'home').map((l) => fillStory(l.text, vars));

  it('friend undefined plans the identical trip to no friend field for 50 seeds', () => {
    for (const s of seeds(50)) {
      for (const bond of [0, 60]) {
        const plain = planExpedition(input(pet({ fear: FEAR_BUGS }), WOODS, s, bond));
        const none = planExpedition({ ...input(pet({ fear: FEAR_BUGS }), WOODS, s, bond), friend: undefined });
        expect(none).toEqual(plain);
        expect('friend' in none).toBe(false);
      }
    }
  });

  it('each encounter scores the better of the two pets for its stat (friend stat plus its trait bonus)', () => {
    const p = pet({ stats: flat(25) });
    const f = friendPet({ stats: { brawn: 10, speed: 20, wits: 60, charm: 25 }, traits: [ENERGETIC, SHY] });
    for (const s of seeds(50)) {
      const solo = planExpedition(input(p, WOODS, s));
      const t = planExpedition(team(p, WOODS, s, f));
      encs(t).forEach((e, i) => {
        const friendScore = f.stats[e.stat] + (e.stat === 'speed' ? 10 : 0);
        expect(e.statScore).toBe(Math.max(encs(solo)[i]!.statScore, friendScore));
      });
    }
  });

  it('a friend never lowers a score and never adds or removes a fear encounter, for 50 seeds', () => {
    const p = pet({ fear: FEAR_BUGS, stats: flat(40) });
    for (const f of [friendPet({ stats: flat(0), traits: [BRAVE, SHY] }), friendPet({ stats: flat(90), fear: FEAR_BUGS })]) {
      for (const s of seeds(50)) {
        const solo = planExpedition(input(p, WOODS, s));
        const t = planExpedition(team(p, WOODS, s, f));
        expect(encs(t).map((e) => [e.encId, e.fear, e.roll, e.options])).toEqual(encs(solo).map((e) => [e.encId, e.fear, e.roll, e.options]));
        encs(t).forEach((e, i) => expect(e.statScore).toBeGreaterThanOrEqual(encs(solo)[i]!.statScore));
        expect(t.loot).toEqual(solo.loot);
        expect(t.endsAt).toBe(solo.endsAt);
      }
    }
  });

  it("fear comes only from your pet: your pet's fear still scares on a team trip", () => {
    const scaredy = pet({ fear: FEAR_BUGS });
    const { exp, i } = fearTrip(scaredy);
    const t = planExpedition(team(scaredy, WOODS, exp.seed, friendPet({ traits: [BRAVE, SHY], stats: flat(100) })));
    expect(encs(t)[i]!.fear).toBe(true);
    expect(t.petAtStart).toEqual(exp.petAtStart);
    expect(decideEncounter(t, i, undefined).encounters![i]!.result).toBe('scared');
    // A friend afraid of bugs adds no fear to a brave pet's trip.
    const brave = pet({ fear: FEAR_BUGS, traits: [BRAVE, SHY] });
    for (const s of seeds(200)) expect(encs(planExpedition(team(brave, WOODS, s, friendPet({ fear: FEAR_BUGS })))).some((e) => e.fear)).toBe(false);
  });

  it('snapshots the friend: petId, name, speciesId, coopId, coopName and stats', () => {
    const f = friendPet({ stats: { brawn: 1, speed: 2, wits: 3, charm: 4 } });
    const t = planExpedition(team(pet(), WOODS, 5, f));
    expect(t.friend).toEqual({
      petId: f.id, name: 'Biscuit', speciesId: f.genes.speciesId, coopId: FRIEND_COOP, coopName: 'Far Farm', stats: { brawn: 1, speed: 2, wits: 3, charm: 4 },
    });
    expect(t.friend!.stats).not.toBe(f.stats);
  });

  it('a team trip has exactly one team aside naming both pets and ends with a team home line', () => {
    for (const s of seeds(100)) {
      for (const bond of [0, 60]) {
        const solo = planExpedition(input(pet(), WOODS, s, bond));
        const t = planExpedition(team(pet(), WOODS, s, friendPet(), bond));
        const asides = t.steps.filter((st) => st.kind === 'aside' && teamAsides.includes(st.text));
        expect(asides).toHaveLength(1);
        expect(asides[0]!.text).toContain('Pip');
        expect(asides[0]!.text).toContain('Biscuit');
        expect(t.steps.at(-1)!.kind).toBe('home');
        expect(teamHomes).toContain(t.steps.at(-1)!.text);
        expect(t.steps).toHaveLength(solo.steps.length + 1);
        expect(t.steps.map((st) => st.at)).toEqual([...t.steps.map((st) => st.at)].sort((a, b) => a - b));
        // Each encounter still sits on an encounter step.
        for (const e of encs(t)) expect(t.steps.find((st) => st.at === e.at)!.kind).toBe('encounter');
        // Without the team aside and home line, the story is the solo one.
        expect(t.steps.filter((st) => !teamAsides.includes(st.text) && st.kind !== 'home' && st.kind !== 'encounter').map((st) => st.text))
          .toEqual(solo.steps.filter((st) => st.kind !== 'home' && st.kind !== 'encounter').map((st) => st.text));
      }
    }
  });

  it('deciding a team trip late equals deciding it on time', () => {
    const p = pet({ fear: FEAR_BUGS });
    const f = friendPet({ stats: flat(60) });
    for (const s of seeds(100)) {
      const e = planExpedition(team(p, WOODS, s, f, 40));
      for (const enc of encs(e)) {
        const at = T0 + enc.closesAt;
        expect(decideDue(e, at + 3 * DAY)).toEqual(decideDue(decideDue(e, at), at + 3 * DAY));
      }
      const end = finishExpedition(decideDue(e, e.endsAt));
      expect(finishExpedition(decideDue(e, e.endsAt + 3 * DAY))).toEqual(end);
      expect(end.friend).toEqual(e.friend);
    }
  });
});

describe('places 1-4 unchanged by Seasons (v0.17.0)', () => {
  /**
   * Every plan, decision and settlement for places 1-4 over 50 seeds, as hash32 of its JSON. The value was captured
   * from the v0.16.0 code before the Old Orchard trip changes, so trips to places 1-4 stay draw-for-draw the same.
   */
  const V0160_DIGEST = 1772007523;
  function friendPet(): Pet {
    const base = rollPet({
      id: '0123456789ab', speciesId: 2, seed: 9, now: 0, name: 'Biscuit',
      origin: { coopId: 'feedbeef', coopName: 'Far Farm', how: 'hatched' },
    });
    return { ...base, stats: flat(30), genes: { ...base.genes, traits: NEUTRAL, fear: FEAR_WATER } };
  }
  function allTrips(season?: number): unknown[] {
    const out: unknown[] = [];
    const pets = [pet({ fear: FEAR_BUGS }), pet({ fear: FEAR_WATER, traits: [GREEDY, ENERGETIC] }), pet({ stats: flat(5), fear: 2 })];
    for (const placeId of [1, 2, 3, 4]) {
      for (const s of seeds(50)) {
        for (const [pi, p] of pets.entries()) {
          for (const bond of [0, 60]) {
            for (const withFriend of [false, true]) {
              const inp: PlanInput = {
                ...input(p, placeId, s, bond), perk: pi === 2 ? { trinketChance: 0.5 } : {},
                ...(withFriend ? { friend: { pet: friendPet(), coopId: 'feedbeef', coopName: 'Far Farm' } } : {}),
                ...(season !== undefined ? { season } : {}),
              };
              const plan = planExpedition(inp);
              const { seasonAtStart: _drop, ...rest } = plan;
              const strip = (e: Expedition): Expedition => { const { seasonAtStart: _s, ...r } = e; return r; };
              out.push(rest);
              out.push(strip(withoutDecor(finishExpedition(decideDue(plan, plan.endsAt)))));
              let picked = plan;
              encs(plan).forEach((e, i) => {
                const choice: Choice = e.fear ? { kind: 'comfort' } : i % 2 ? { kind: 'treat', dishId: 1 } : { kind: 'stat', stat: e.options[0] };
                picked = decideEncounter(picked, i, choice);
              });
              out.push(strip(withoutDecor(finishExpedition(decideDue(picked, picked.endsAt)))));
            }
          }
        }
      }
    }
    return out;
  }

  it('plans, decides and settles trips to places 1-4 exactly as v0.16.0 did', () => {
    expect(hash32(JSON.stringify(allTrips()))).toBe(V0160_DIGEST);
  });
});

describe('Old Orchard and seasonal finds (v0.17.0)', () => {
  const ORCHARD = 5;
  const strip = (e: Expedition): Expedition => { const { seasonAtStart: _s, ...r } = e; return r; };
  const seasonal = (p: Pet, placeId: number, seed: number, season: number, bond = 0): PlanInput => ({ ...input(p, placeId, seed, bond), season });
  const orchardLine = (season: number): string => fillStory(getSeason(season)!.orchard, name);
  const findHits = (seed: number): boolean => createRng(hash32('season', seed)).chance(TUNING.seasonFindChance);

  it('for places 1-4, planExpedition with season 1..4 equals the plan without season apart from seasonAtStart, for 50 seeds', () => {
    for (const placeId of [1, 2, 3, 4]) {
      for (const s of seeds(50)) {
        for (const bond of [0, 60]) {
          const plain = planExpedition(input(pet({ fear: FEAR_BUGS }), placeId, s, bond));
          expect('seasonAtStart' in plain).toBe(false);
          for (const season of [1, 2, 3, 4]) {
            expect(planExpedition(seasonal(pet({ fear: FEAR_BUGS }), placeId, s, season, bond))).toEqual({ ...plain, seasonAtStart: season });
          }
        }
      }
    }
  });

  it('for places 1-4, decideEncounter and decideDue give identical trips with and without seasonAtStart', () => {
    for (const placeId of [1, 2, 3, 4]) {
      for (const s of seeds(50)) {
        const p = pet({ fear: FEAR_BUGS, traits: [GREEDY, SHY] });
        const plain = planExpedition(input(p, placeId, s, 40));
        for (const season of [1, 4]) {
          const withSeason = planExpedition(seasonal(p, placeId, s, season, 40));
          expect(strip(decideDue(withSeason, Infinity))).toEqual(decideDue(plain, Infinity));
          encs(plain).forEach((e, i) => {
            const choice: Choice = e.fear ? { kind: 'comfort' } : { kind: 'stat', stat: e.options[1] };
            expect(strip(decideEncounter(withSeason, i, choice))).toEqual(decideEncounter(plain, i, choice));
          });
        }
      }
    }
  });

  it('foodTable and trinketPool return the place tables themselves for places 1-4', () => {
    for (const place of PLACES.filter((pl) => pl.id <= 4)) {
      for (const season of [undefined, 1, 2, 3, 4, 9]) {
        expect(foodTable(place.key, season)).toBe(PLACE_TUNING[place.key].foods);
        expect(trinketPool(place, season)).toBe(place.trinkets);
      }
    }
  });

  it('an Old Orchard trip opens with the season orchard line as its first step, and its encounters still point at their steps', () => {
    for (const season of [1, 2, 3, 4]) {
      for (const s of seeds(50)) {
        const e = planExpedition(seasonal(pet({ fear: FEAR_BUGS }), ORCHARD, s, season));
        expect(e.seasonAtStart).toBe(season);
        expect(e.steps[0]).toEqual({ at: e.steps[0]!.at, kind: 'aside', text: orchardLine(season) });
        for (const enc of encs(e)) expect(e.steps.find((st) => st.at === enc.at)!.kind).toBe('encounter');
        // With a Bond line, which may land in front of it, the season line still comes before every encounter.
        const b = planExpedition(seasonal(pet({ fear: FEAR_BUGS }), ORCHARD, s, season, 60));
        const at = b.steps.findIndex((st) => st.text === orchardLine(season));
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(b.steps.findIndex((st) => st.kind === 'encounter'));
        for (const enc of encs(b)) expect(b.steps.find((st) => st.at === enc.at)!.kind).toBe('encounter');
      }
    }
    // No season (a plan from before v0.17.0): no opening line.
    const none = planExpedition(input(pet(), ORCHARD, 1));
    expect(none.steps.some((st) => st.text === orchardLine(1))).toBe(false);
    expect('seasonAtStart' in none).toBe(false);
  });

  it('an Old Orchard win draws from the table with the season food at weight 4; over 200 seeds the winter food appears and no other season food does', () => {
    expect(foodTable('old-orchard', 4)).toEqual([...PLACE_TUNING['old-orchard'].foods, [14, 4]]);
    expect(foodTable('old-orchard', 1)).toEqual([...PLACE_TUNING['old-orchard'].foods, [11, 4]]);
    expect(foodTable('old-orchard', undefined)).toBe(PLACE_TUNING['old-orchard'].foods);
    expect(foodTable('old-orchard', 9)).toBe(PLACE_TUNING['old-orchard'].foods);
    const strong = pet({ stats: flat(100) });
    const got = new Set<number>();
    for (const s of seeds(200)) {
      const e = decideDue(planExpedition(seasonal(strong, ORCHARD, s, 4)), Infinity);
      for (const id of Object.keys(e.loot.foods)) got.add(Number(id));
    }
    expect(got.has(14)).toBe(true);
    for (const other of [11, 12, 13]) expect(got.has(other)).toBe(false);
  });

  it('an Old Orchard trinket is always the season trinket (17 in spring, 20 in winter)', () => {
    const orchard = PLACES.find((pl) => pl.id === ORCHARD)!;
    expect(trinketPool(orchard, 1)).toEqual([17]);
    expect(trinketPool(orchard, 4)).toEqual([20]);
    expect(trinketPool(orchard, 9)).toEqual([]);
    for (const [season, want] of [[1, 17], [4, 20]] as const) {
      for (const s of seeds(200)) {
        const e = planExpedition({ ...seasonal(pet(), ORCHARD, s, season), perk: { trinketChance: 1 } });
        expect(e.loot.trinketId).toBe(want);
      }
    }
    // An unknown season has an empty pool: the hit finds nothing and adds no find step.
    for (const s of seeds(50)) {
      const e = planExpedition({ ...seasonal(pet(), ORCHARD, s, 9), perk: { trinketChance: 1 } });
      expect(e.loot.trinketId).toBeUndefined();
      expect(e.steps.filter((st) => st.kind === 'find')).toHaveLength(e.loot.eggSpeciesId === undefined ? 0 : 1);
    }
  });

  it('seasonFind uses its own stream: the consolation result is unchanged, and the find adds 1 season food and one find step just before home', () => {
    const line = fillStory(SEASON_FIND_LINE, { name: 'Pip', food: 'Chestnut', season: 'winter' });
    expect(line).toBe('Pip found Chestnut, fresh for winter!');
    let hits = 0;
    for (const s of seeds(500)) {
      const decided = decideDue(planExpedition(seasonal(pet({ stats: flat(s % 2 ? 0 : 100) }), WOODS, s, 4)), Infinity);
      const cons = withoutDecor(finishExpedition(strip(decided)));
      const done = withoutDecor(finishExpedition(decided));
      if (!findHits(s)) {
        expect(seasonFind(decided)).toBe(decided);
        expect(done).toEqual({ ...cons, seasonAtStart: 4 });
        continue;
      }
      hits++;
      const home = cons.steps.at(-1)!;
      expect(done).toEqual({
        ...cons, seasonAtStart: 4,
        loot: { ...cons.loot, foods: { ...cons.loot.foods, 14: (cons.loot.foods[14] ?? 0) + 1 } },
        steps: [...cons.steps.slice(0, -1), { at: home.at, kind: 'find', text: line }, home],
      });
    }
    expect(hits).toBeGreaterThan(20);
    expect(hits).toBeLessThan(90);
  });

  it('seasonFind does nothing for a scared trip, a trip with no seasonAtStart, an unknown season, or a v0.6.0 trip', () => {
    const s = seeds(500).find(findHits)!;
    const hit = decideDue(planExpedition(seasonal(pet(), WOODS, s, 4)), Infinity);
    expect(seasonFind(hit)).not.toBe(hit);
    const scared = { ...hit, fearHit: true };
    expect(seasonFind(scared)).toBe(scared);
    const noSeason = strip(hit);
    expect(seasonFind(noSeason)).toBe(noSeason);
    const unknown = { ...hit, seasonAtStart: 9 };
    expect(seasonFind(unknown)).toBe(unknown);
    const old = { ...resolveExpedition(oldInput(pet(), WOODS, s)), seasonAtStart: 4 };
    expect(old.encounters).toBeUndefined();
    expect(seasonFind(old)).toBe(old);
    // A really scared trip, with a season snapshot, at a seed whose season draw would hit.
    const p = pet({ fear: FEAR_BUGS, stats: flat(0) });
    const real = seeds(5000).map((x) => decideDue(planExpedition(seasonal(p, WOODS, x, 4)), Infinity))
      .find((e) => e.fearHit && findHits(e.seed))!;
    expect(real).toBeDefined();
    expect(finishExpedition(real)).toBe(real);
  });
});

describe('decor finds (v0.18.0)', () => {
  const decorHits = (seed: number): boolean => createRng(hash32('decor', seed)).chance(TUNING.decorFindChance);
  const seasonal = (p: Pet, placeId: number, seed: number, season: number): PlanInput => ({ ...input(p, placeId, seed), season });
  const stripDecor = (e: Expedition): Expedition => {
    if (e.loot.decorId === undefined) return e;
    const { decorId: _d, ...loot } = e.loot;
    return { ...e, loot, steps: [...e.steps.slice(0, -2), e.steps.at(-1)!] };
  };

  it('decorFind uses its own stream: seasonFind and consolation results are unchanged, and a hit adds decorId and one find step just before home', () => {
    let hits = 0;
    for (const placeId of [1, 2, 3, 4, 5]) {
      for (const s of seeds(200)) {
        const decided = decideDue(planExpedition(seasonal(pet({ stats: flat(s % 2 ? 0 : 100) }), placeId, s, 1 + (s % 4))), Infinity);
        if (decided.fearHit) continue;
        const done = finishExpedition(decided);
        const without = stripDecor(done);
        expect(decorFind(without)).toEqual(done);
        if (!decorHits(s)) {
          expect(done.loot.decorId).toBeUndefined();
          expect(decorFind(without)).toBe(without);
          continue;
        }
        hits++;
        const def = decorOfPlace(placeId)!;
        const home = without.steps.at(-1)!;
        expect(done).toEqual({
          ...without,
          loot: { ...without.loot, decorId: def.id },
          steps: [...without.steps.slice(0, -1), { at: home.at, kind: 'find', text: fillStory(DECOR_FIND_LINE, { name: 'Pip', decor: withArticle(def.name) }) }, home],
        });
      }
    }
    expect(hits).toBeGreaterThan(40);
    expect(hits).toBeLessThan(130);
  });

  it('decorFind does nothing for a scared trip, a v0.6.0 trip, or a trip with no encounters; over 400 seeds it hits about 8%', () => {
    const s = seeds(500).find(decorHits)!;
    const hit = decideDue(planExpedition(input(pet(), WOODS, s)), Infinity);
    expect(hit.fearHit).toBeFalsy();
    expect(decorFind(hit)).not.toBe(hit);
    const scared = { ...hit, fearHit: true };
    expect(decorFind(scared)).toBe(scared);
    const { encounters: _e, ...noEnc } = hit;
    expect(decorFind(noEnc)).toBe(noEnc);
    const old = resolveExpedition(oldInput(pet(), WOODS, s));
    expect(old.encounters).toBeUndefined();
    expect(decorFind(old)).toBe(old);
    const unknownPlace = { ...hit, placeId: 99 };
    expect(decorFind(unknownPlace)).toBe(unknownPlace);
    const n = seeds(400).filter(decorHits).length;
    expect(n).toBeGreaterThan(15);
    expect(n).toBeLessThan(50);
    const found = seeds(400).filter((x) => finishExpedition(decideDue(planExpedition(input(pet(), WOODS, x)), Infinity)).loot.decorId !== undefined);
    expect(found.every(decorHits)).toBe(true);
  });

  it('the decor find line names the place piece with its article', () => {
    expect(DECOR_FIND_LINE).toBe('{name} found {decor} for the coop!');
    const s = seeds(500).find(decorHits)!;
    const done = finishExpedition(decideDue(planExpedition(input(pet(), WOODS, s)), Infinity));
    expect(done.loot.decorId).toBe(4);
    expect(done.steps.at(-2)).toEqual({ at: done.steps.at(-1)!.at, kind: 'find', text: 'Pip found a Mushroom Stool for the coop!' });
    const orchard = finishExpedition(decideDue(planExpedition(input(pet(), 5, s)), Infinity));
    if (orchard.loot.decorId !== undefined) expect(orchard.steps.at(-2)!.text).toBe('Pip found a Birdbath for the coop!');
    expect(fillStory(DECOR_FIND_LINE, { name: 'Pip', decor: withArticle('Old Lantern') })).toBe('Pip found an Old Lantern for the coop!');
  });
});
