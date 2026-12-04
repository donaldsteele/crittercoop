import { describe, expect, it } from 'vitest';
import { CONTENT_TABLES, FEARS, LEAGUE, LEAGUE_TIER_NAMES, SPAR_TRAIT_EFFECTS, TRAITS, getSpecies, isHybrid } from '../data';
import { testEnv } from './env';
import { hash32 } from './hash';
import { LEAGUE_COOP_ID, LEAGUE_TIERS, afterWin, canChallenge, leaguePayload, opponentsOfTier, partnerPayload, progressOf } from './league';
import type { LeagueProgress } from './league';
import { createRng } from './rng';
import { SPAR_SIM_VERSION, decodeAnyCode, encodeSparCode } from './sharecode';
import { pickPlan, sideOf, simulateSpar } from './spar';
import type { Pet } from './types';

const NOW = Date.UTC(2026, 11, 4);
const avg = (p: Pet): number => (p.stats.brawn + p.stats.speed + p.stats.wits + p.stats.charm) / 4;

describe('league table', () => {
  it('is frozen: the table hash is pinned', () => {
    // FROZEN. The table is append-only once released; a changed hash means an opponent changed.
    expect(hash32(JSON.stringify(LEAGUE))).toBe(356585634);
  });

  it('has 24 opponents with consistent index, tier and slot, and 8 tier names', () => {
    expect(LEAGUE).toHaveLength(24);
    expect(LEAGUE_TIER_NAMES).toHaveLength(LEAGUE_TIERS);
    LEAGUE.forEach((o, i) => {
      expect(o.index).toBe(i);
      expect(o.tier).toBe(Math.floor(i / 3) + 1);
      expect(o.slot).toBe((i % 3) + 1);
      expect(o.trainer).toMatch(/^Coach [A-Za-z]+$/);
    });
  });

  it('has unique 12-hex ids, adult pets, base species only and no species repeat within a tier', () => {
    expect(new Set(LEAGUE.map((o) => o.pet.id)).size).toBe(24);
    for (const o of LEAGUE) {
      expect(o.pet.id).toMatch(/^[0-9a-f]{12}$/);
      expect(o.pet.stage).toBe('adult');
      expect(isHybrid(o.pet.genes.speciesId)).toBe(false);
    }
    for (let t = 1; t <= LEAGUE_TIERS; t++) {
      const ids = opponentsOfTier(t).map((o) => o.pet.genes.speciesId);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
    }
  });

  it('uses only content that exists', () => {
    const has = (table: string, id: number): boolean => (CONTENT_TABLES[table] ?? []).some((e) => e.id === id);
    for (const o of LEAGUE) {
      const g = o.pet.genes;
      const sp = getSpecies(g.speciesId)!;
      expect(sp, 'species').toBeDefined();
      expect(sp.forms.some((f) => f.id === g.formId), 'form').toBe(true);
      expect(sp.patterns.some((p) => p.id === g.patternId), 'pattern').toBe(true);
      for (const t of g.traits) expect(has('traits', t), 'trait').toBe(true);
      expect(has('fears', g.fear), 'fear').toBe(true);
    }
  });

  it('round-trips through a spar code unchanged', () => {
    for (const o of LEAGUE) {
      const code = encodeSparCode({
        pet: o.pet, senderCoopId: LEAGUE_COOP_ID, senderCoopName: o.trainer, plan: ['pounce', 'guard', 'trick'], nonce: 1, simVersion: SPAR_SIM_VERSION, replyTo: 0,
      });
      const d = decodeAnyCode(code);
      expect(d.ok && d.kind === 'spar' ? d.payload.pet : null).toEqual(o.pet);
    }
  });

  it('gets stronger tier by tier on average', () => {
    const tierAvg = (t: number): number => opponentsOfTier(t).reduce((s, o) => s + avg(o.pet), 0) / 3;
    for (let t = 2; t <= LEAGUE_TIERS; t++) expect(tierAvg(t)).toBeGreaterThan(tierAvg(t - 1));
  });

  it('ramps evenly from tier 3 up: each tier is 3-7 stat points above the last', () => {
    const tierAvg = (t: number): number => opponentsOfTier(t).reduce((s, o) => s + avg(o.pet), 0) / 3;
    for (let t = 3; t <= LEAGUE_TIERS; t++) {
      const step = tierAvg(t) - tierAvg(t - 1);
      expect(step, `tier ${t}`).toBeGreaterThanOrEqual(3);
      expect(step, `tier ${t}`).toBeLessThanOrEqual(7);
    }
  });

  it('builds a payload for each opponent', () => {
    const env = testEnv(NOW, 3);
    const p = leaguePayload(5, env);
    expect(p.senderCoopId).toBe(LEAGUE_COOP_ID);
    expect(p.senderCoopName).toBe(LEAGUE[5]!.trainer);
    expect(p.pet).toEqual(LEAGUE[5]!.pet);
    expect(p.replyTo).toBe(0);
    expect(() => leaguePayload(24, env)).toThrow();
  });
});

describe('progress', () => {
  const fresh = (): LeagueProgress => ({ tier: 1, beaten: [] });
  const life = (league?: LeagueProgress) => ({ league }) as unknown as Parameters<typeof progressOf>[0];

  it('progressOf defaults to tier 1', () => {
    expect(progressOf(life())).toEqual({ tier: 1, beaten: [] });
    expect(progressOf(life({ tier: 3, beaten: [0, 1, 2, 3], champion: true }))).toEqual({ tier: 3, beaten: [0, 1, 2, 3], champion: true });
  });

  it('canChallenge locks later tiers', () => {
    expect(canChallenge(fresh(), 2)).toBe(true);
    expect(canChallenge(fresh(), 3)).toBe(false);
    expect(canChallenge({ tier: 2, beaten: [0, 1, 2] }, 3)).toBe(true);
    expect(canChallenge({ tier: 2, beaten: [0, 1, 2] }, 0)).toBe(true);
    expect(canChallenge({ tier: 2, beaten: [] }, 6)).toBe(false);
    expect(canChallenge({ tier: 8, beaten: [] }, 24)).toBe(false);
  });

  it('counts only the first win against an opponent', () => {
    const a = afterWin(fresh(), 1);
    expect(a).toEqual({ progress: { tier: 1, beaten: [1] }, firstWin: true, tierUp: null, champion: false });
    const b = afterWin(a.progress, 1);
    expect(b.firstWin).toBe(false);
    expect(b.progress).toEqual(a.progress);
  });

  it('rises a tier after the third distinct win, in any order', () => {
    let p = fresh();
    expect(afterWin(p, 2).tierUp).toBeNull();
    p = afterWin(p, 2).progress;
    p = afterWin(p, 0).progress;
    const last = afterWin(p, 1);
    expect(last.tierUp).toBe(2);
    expect(last.progress.tier).toBe(2);
    expect(last.progress.beaten).toEqual([2, 0, 1]);
  });

  it('does not tier up from rematches in earlier tiers', () => {
    const p: LeagueProgress = { tier: 2, beaten: [0, 1, 2, 3] };
    const r = afterWin(p, 0);
    expect(r).toEqual({ progress: p, firstWin: false, tierUp: null, champion: false });
  });

  it('ignores locked or unknown opponents', () => {
    const p: LeagueProgress = { tier: 1, beaten: [0] };
    for (const index of [3, 23, 24, -1]) {
      expect(afterWin(p, index)).toEqual({ progress: p, firstWin: false, tierUp: null, champion: false });
    }
  });

  it('crowns the champion exactly once', () => {
    let p: LeagueProgress = { tier: 8, beaten: [21, 22] };
    const crown = afterWin(p, 23);
    expect(crown.champion).toBe(true);
    expect(crown.tierUp).toBeNull();
    expect(crown.progress).toEqual({ tier: 8, beaten: [21, 22, 23], champion: true });
    p = crown.progress;
    expect(afterWin(p, 23).champion).toBe(false);
    expect(afterWin(p, 21).champion).toBe(false);
  });
});

describe('partnerPayload', () => {
  const mine = (stats: Pet['stats']): Pet => ({ ...LEAGUE[0]!.pet, id: '0123456789ab', stats });

  it('keeps stats within 5 of mine, clamped to 0..100', () => {
    const me = mine({ brawn: 98, speed: 2, wits: 50, charm: 100 });
    const env = testEnv(NOW, 9);
    for (let i = 0; i < 200; i++) {
      const p = partnerPayload(me, env);
      for (const k of ['brawn', 'speed', 'wits', 'charm'] as const) {
        expect(Math.abs(p.pet.stats[k] - me.stats[k])).toBeLessThanOrEqual(5);
        expect(p.pet.stats[k]).toBeGreaterThanOrEqual(0);
        expect(p.pet.stats[k]).toBeLessThanOrEqual(100);
      }
    }
  });

  it('is a fresh adult, base-species, sparring-partner snapshot', () => {
    const me = mine({ brawn: 50, speed: 50, wits: 50, charm: 50 });
    const env = testEnv(NOW, 4);
    for (let i = 0; i < 50; i++) {
      const p = partnerPayload(me, env);
      expect(p.pet.id).not.toBe(me.id);
      expect(p.pet.id).toMatch(/^[0-9a-f]{12}$/);
      expect(p.pet.stage).toBe('adult');
      expect(isHybrid(p.pet.genes.speciesId)).toBe(false);
      expect(p.pet.genes.traits[0]).not.toBe(p.pet.genes.traits[1]);
      for (const t of p.pet.genes.traits) expect(TRAITS.find((d) => d.id === t)?.rollable).toBe(true);
      expect(p.senderCoopId).toBe(LEAGUE_COOP_ID);
      expect(p.senderCoopName).toBe('Sparring partner');
    }
  });

  it('is deterministic for a given env seed', () => {
    const me = mine({ brawn: 40, speed: 30, wits: 20, charm: 10 });
    expect(partnerPayload(me, testEnv(NOW, 11))).toEqual(partnerPayload(me, testEnv(NOW, 11)));
    expect(partnerPayload(me, testEnv(NOW, 11))).not.toEqual(partnerPayload(me, testEnv(NOW, 12)));
  });
});

describe('balance', () => {
  const FIGHTS = 400;
  // Neutral traits (no spar effect, no plan lean) and a fear no arena event triggers: the challenger is pure stats.
  const neutral = TRAITS.filter((t) => !SPAR_TRAIT_EFFECTS[t.key] && ['cheerful', 'chatty'].includes(t.key)).map((t) => t.id);
  const calmFear = FEARS.find((f) => f.key === 'heights')!.id;
  const challenger = (v: number): Pet => ({
    ...LEAGUE[0]!.pet, id: '0123456789ab', name: 'Tester', stage: 'adult',
    stats: { brawn: v, speed: v, wits: v, charm: v },
    genes: { ...LEAGUE[0]!.pet.genes, traits: [neutral[0]!, neutral[1]!], fear: calmFear },
    origin: { coopId: '00000001', coopName: 'Tester', how: 'hatched' },
  });

  function winRate(me: Pet, index: number): number {
    const rng = createRng(1000 + index);
    const opp = LEAGUE[index]!.pet;
    let wins = 0;
    for (let i = 0; i < FIGHTS; i++) {
      const n1 = rng.int(2 ** 32);
      const n2 = rng.int(2 ** 32);
      const a = { pet: me, senderCoopId: '00000001', senderCoopName: 'Tester', plan: pickPlan(me, createRng(n1)), nonce: n1, simVersion: SPAR_SIM_VERSION, replyTo: 0 };
      const b = { pet: opp, senderCoopId: LEAGUE_COOP_ID, senderCoopName: 'Coach', plan: pickPlan(opp, createRng(n2)), nonce: n2, simVersion: SPAR_SIM_VERSION, replyTo: 0 };
      const r = simulateSpar(a, b);
      if (r.winner === sideOf(r, a)) wins++;
    }
    return wins / FIGHTS;
  }

  it('a fresh pet (all 25) beats each tier-1 opponent at least 60%', () => {
    for (const o of opponentsOfTier(1)) expect(winRate(challenger(25), o.index), o.trainer).toBeGreaterThanOrEqual(0.6);
  });
  it('a fresh pet (all 25) beats each tier-3 opponent at most 35%', () => {
    for (const o of opponentsOfTier(3)) expect(winRate(challenger(25), o.index), o.trainer).toBeLessThanOrEqual(0.35);
  });
  it('a trained pet (all 50) beats each tier-8 opponent 40-60%', () => {
    for (const o of opponentsOfTier(8)) {
      const r = winRate(challenger(50), o.index);
      expect(r, o.trainer).toBeGreaterThanOrEqual(0.4);
      expect(r, o.trainer).toBeLessThanOrEqual(0.6);
    }
  });
});
