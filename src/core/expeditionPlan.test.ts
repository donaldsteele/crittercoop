import { describe, expect, it } from 'vitest';
import { ENCOUNTERS, FEAR_LINES, HOME_LINES, PLACES, PLACE_TUNING, TUNING, fillStory } from '../data';
import { testEnv } from './env';
import { resolveExpedition, revealedSteps, timeLeft } from './expedition';
import type { ExpeditionInput } from './expedition';
import { decideDue, decideEncounter, finishExpedition, openEncounter, planExpedition } from './expeditionPlan';
import type { PlanInput } from './expeditionPlan';
import { settleReturns } from './expeditionOps';
import { rollPet } from './generate';
import type { CoopState, Expedition, Pet, Stats } from './types';

const WOODS = 1;
const PEAKS = 3;
const FEAR_BUGS = 7; // a Mossy Woods hazard (beetle-swarm)
const FEAR_WATER = 5; // a Sunken Shore hazard only
const BRAVE = 3;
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

/** A seed whose plan has a fear encounter that isn't the last step before home, with its index. */
function fearTrip(p: Pet, bond = 0): { exp: Expedition; i: number } {
  for (const s of seeds(5000)) {
    const exp = planExpedition(input(p, WOODS, s, bond));
    const i = encs(exp).findIndex((e) => e.fear);
    if (i >= 0 && i < encs(exp).length - 1) return { exp, i };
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

  it('a brave pet never has a fear encounter', () => {
    const p = pet({ fear: FEAR_BUGS, traits: [BRAVE, SHY] });
    expect(seeds(500).some((s) => encs(planExpedition(input(p, WOODS, s))).some((x) => x.fear))).toBe(false);
  });

  it('snapshots the Bond value at the start', () => {
    expect(planExpedition(input(pet(), WOODS, 1, 60)).bondAtStart).toBe(60);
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
    const decided = decideEncounter(e, 0, pet(), undefined);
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
          expect(decideDue(e, p, at + 3 * DAY)).toEqual(decideDue(decideDue(e, p, at), p, at + 3 * DAY));
        }
        const end = decideDue(e, p, e.endsAt);
        expect(decideDue(e, p, e.endsAt + 3 * DAY)).toEqual(end);
        expect(encs(end).every((x) => x.result !== undefined)).toBe(true);
      }
    }
  });

  it('decides only closed windows, and leaves the trip untouched when nothing is due', () => {
    const e = planExpedition(input(pet(), PEAKS, 9));
    expect(decideDue(e, pet(), T0 + encs(e)[0]!.closesAt - 1)).toBe(e);
    const one = decideDue(e, pet(), T0 + encs(e)[0]!.closesAt);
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
          const none = encs(decideEncounter(e, i, p, undefined))[i]!.result;
          const match = encs(decideEncounter(e, i, p, { kind: 'stat', stat: enc.stat }))[i]!.result;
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
      const e = planExpedition(input(pet(), WOODS, s, bond));
      const i = encs(e).findIndex((x) => !x.fear && diff - gap - x.roll >= 0 && diff - gap - x.roll <= 100);
      if (i < 0) continue;
      const enc = encs(e)[i]!;
      const p = pet({ stats: { ...flat(0), [enc.stat]: diff - gap - enc.roll } as Stats });
      return { e, i, p, enc };
    }
    throw new Error('no encounter');
  }
  const resultOf = (e: Expedition, i: number) => encs(e)[i]!.result;

  it('the treat bonus is 15, the other stat 3, comfort 0', () => {
    const at15 = atGap(15);
    expect(resultOf(decideEncounter(at15.e, at15.i, at15.p, undefined), at15.i)).toBe('lose');
    expect(resultOf(decideEncounter(at15.e, at15.i, at15.p, { kind: 'treat', dishId: 1 }), at15.i)).toBe('win');
    const at16 = atGap(16);
    expect(resultOf(decideEncounter(at16.e, at16.i, at16.p, { kind: 'treat', dishId: 1 }), at16.i)).toBe('lose');
    const at3 = atGap(3);
    const other = at3.enc.options[1];
    expect(resultOf(decideEncounter(at3.e, at3.i, at3.p, { kind: 'stat', stat: other }), at3.i)).toBe('win');
    expect(resultOf(decideEncounter(at3.e, at3.i, at3.p, { kind: 'comfort' }), at3.i)).toBe('lose');
    const at4 = atGap(4);
    expect(resultOf(decideEncounter(at4.e, at4.i, at4.p, { kind: 'stat', stat: at4.enc.options[1] }), at4.i)).toBe('lose');
  });

  it('Bond 100 adds 5, from the snapshot taken at the start', () => {
    const at5 = atGap(5, 100);
    expect(resultOf(decideEncounter(at5.e, at5.i, at5.p, undefined), at5.i)).toBe('win');
    expect(resultOf(decideEncounter({ ...at5.e, bondAtStart: 0 }, at5.i, at5.p, undefined), at5.i)).toBe('lose');
    const at6 = atGap(6, 100);
    expect(resultOf(decideEncounter(at6.e, at6.i, at6.p, undefined), at6.i)).toBe('lose');
  });

  it('a win adds food from the encounter stream and rewrites the step; a choice adds a prefix', () => {
    const p = pet({ stats: flat(100) });
    const e = planExpedition(input(p, WOODS, 4));
    const i = encs(e).findIndex((x) => !x.fear);
    const enc = encs(e)[i]!;
    const def = ENCOUNTERS['mossy-woods'].find((d) => d.key === enc.encId)!;
    const won = decideEncounter(e, i, p, undefined);
    expect(resultOf(won, i)).toBe('win');
    expect(Object.values(won.loot.foods).reduce((a, b) => a + b, 0)).toBe(1);
    const step = won.steps.find((st) => st.at === enc.at)!;
    expect(step).toEqual({ at: enc.at, kind: 'win', text: fillStory(def.win, { ...name, place: 'Mossy Woods', fear: expect.any(String) }) });
    const cheered = decideEncounter(e, i, p, { kind: 'stat', stat: enc.stat });
    expect(encs(cheered)[i]!.chosen).toEqual({ kind: 'stat', stat: enc.stat });
    expect(cheered.steps.find((st) => st.at === enc.at)!.text).toMatch(/^You cheered: Pip /);
    // The food doesn't depend on the choice.
    expect(cheered.loot).toEqual(won.loot);
    // Deciding twice changes nothing.
    expect(decideEncounter(won, i, p, { kind: 'stat', stat: enc.stat })).toBe(won);
  });

  it('scared at a fear: endsAt shrinks, no finds, later encounters dropped, and the last step is home', () => {
    const p = pet({ fear: FEAR_BUGS, stats: flat(100) });
    const { exp, i } = fearTrip(p);
    const enc = encs(exp)[i]!;
    const withFinds = { ...exp, loot: { ...exp.loot, eggSpeciesId: 1, trinketId: 1 } };
    const out = decideEncounter(withFinds, i, p, undefined);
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
    expect(decideDue(out, p, out.endsAt + DAY)).toEqual(out);
    expect(openEncounter(out, exp.startedAt + exp.steps.at(-2)!.at)).toBeUndefined();
    // revealedSteps and timeLeft read the shortened trip.
    expect(timeLeft(out, exp.startedAt + enc.at)).toBe(short - enc.at);
    expect(revealedSteps(out, exp.endsAt).at(-1)!.kind).toBe('home');
  });

  it('a stat or treat choice at a fear does not help: only comfort does', () => {
    const p = pet({ fear: FEAR_BUGS });
    const { exp, i } = fearTrip(p);
    expect(resultOf(decideEncounter(exp, i, p, { kind: 'treat', dishId: 1 }), i)).toBe('scared');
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
        const out = decideEncounter(e, i, p, { kind: 'comfort' });
        expect(['win', 'lose']).toContain(resultOf(out, i));
        expect(out.steps.find((st) => st.at === enc.at)!.text).toMatch(/^You comforted Pip: /);
        if (resultOf(decideEncounter({ ...e, bondAtStart: 0 }, i, p, { kind: 'comfort' }), i) === 'scared') failed0++;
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
    const lost = seeds(200).map((s) => decideDue(planExpedition(input(weak, WOODS, s)), weak, Infinity))
      .find((e) => encs(e).every((x) => x.result === 'lose'))!;
    expect(lost).toBeDefined();
    const done = finishExpedition(lost, weak);
    expect(Object.values(done.loot.foods).reduce((a, b) => a + b, 0)).toBe(1);
    expect(done.steps.at(-2)!.kind).toBe('find');
    expect(done.steps.at(-1)!.kind).toBe('home');
    expect(finishExpedition(lost, weak)).toEqual(done);

    const strong = pet({ stats: flat(100) });
    const won = decideDue(planExpedition(input(strong, WOODS, 2)), strong, Infinity);
    expect(finishExpedition(won, strong)).toEqual(won);

    const scaredPet = pet({ fear: FEAR_BUGS, stats: flat(0) });
    const scared = decideDue(fearTrip(scaredPet).exp, scaredPet, Infinity);
    expect(scared.fearHit).toBe(true);
    expect(finishExpedition(scared, scaredPet)).toEqual(scared);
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
          if (encs(decideEncounter(fresh, i, p, undefined))[i]!.result === 'win') newWin++;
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

  it('decides due windows on a trip still in flight, and settles a scared trip at its shortened end', () => {
    const { exp, i } = fearTrip(p12);
    const closes = exp.startedAt + encs(exp)[i]!.closesAt;
    const mid = settleReturns(coopWith(p12, exp), closes, testEnv(closes)).coop;
    const away = mid.pets[p12.id]!.life.away;
    const expected = decideDue(exp, p12, closes);
    if (expected.endsAt <= closes) {
      expect(away).toBeUndefined();
      expect(mid.reports!.at(-1)!.endsAt).toBe(expected.endsAt);
    } else {
      expect(away).toEqual(expected);
    }
    expect(encs(expected)[i]!.result).toBe('scared');
  });

  it('a new trip settles with every encounter decided and its finish applied', () => {
    for (const s of seeds(20)) {
      const exp = planExpedition(input(p12, PEAKS, s));
      const { coop } = settleReturns(coopWith(p12, exp), exp.endsAt + DAY, testEnv(exp.endsAt + DAY));
      const report = coop.reports!.at(-1)!;
      const expected = finishExpedition(decideDue(exp, p12, exp.endsAt + DAY), p12);
      expect(report).toEqual({ ...expected, petId: p12.id, petName: 'Pip', seen: false });
      expect(report.encounters!.every((x) => x.result !== undefined)).toBe(true);
      const total = Object.values(report.loot.foods).reduce((a, b) => a + b, 0);
      expect(Object.values(coop.inventory).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});
