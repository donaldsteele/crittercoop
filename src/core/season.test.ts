import { expect, test } from 'vitest';
import { SEASONS, TUNING } from '../data';
import { DK } from '../data/diaryKinds';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { noteSeason, seasonIdAt, seasonLook, seasonMode, seasonNow, seasonDecor, seasonTreat, setSeasons } from './season';
import type { CoopState, Expedition, Genes, Pet, PetEntry, PetLife } from './types';

const DAY = 86_400_000;
/** Mid-month noon UTC: the same local month in every time zone. */
const mid = (month: number): number => Date.UTC(2026, month, 15, 12);
const SPRING = mid(3);
const DEC = mid(11);

function entry(n: number, life: Partial<PetLife> = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 9, hatedFood: 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: `abcdef01234567${n.toString(16).padStart(2, '0')}`, name: `Pip${n}`, seed: n, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: SPRING - 30 * DAY, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return { pet, life: { needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: SPRING, lastCareAt: SPRING, sleeping: false, ...life } };
}

function coopAt(...entries: PetEntry[]): CoopState {
  const r = newCoop('Season barn', testEnv(SPRING - 30 * DAY, 1));
  if (!r.ok) throw new Error(r.error);
  return entries.reduce((c, e) => withEntry(c, e), { ...r.coop, pets: {}, registry: {} } as CoopState);
}

const k18 = (e: PetEntry): { at: number; k: number; a?: number }[] => (e.life.diary ?? []).filter((d) => d.k === DK.season);
const ok = (r: { ok: true; coop: CoopState } | { ok: false; error: string }): CoopState => {
  if (!r.ok) throw new Error(r.error);
  return r.coop;
};

test('seasonIdAt: north Mar-May 1, Jun-Aug 2, Sep-Nov 3, Dec-Feb 4; south shifts six months (December is 2)', () => {
  const north = [4, 4, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4];
  const south = [2, 2, 3, 3, 3, 4, 4, 4, 1, 1, 1, 2];
  for (let m = 0; m < 12; m++) {
    expect(seasonIdAt(m, false), `north ${m}`).toBe(north[m]);
    expect(seasonIdAt(m, true), `south ${m}`).toBe(south[m]);
  }
  expect(seasonIdAt(11, true)).toBe(2);
});

test('seasonNow follows the stored hemisphere even when off; seasonLook is undefined when off and the key otherwise', () => {
  expect(seasonNow({ muted: false }, DEC).key).toBe('winter');
  expect(seasonNow({ muted: false, seasons: { south: true } }, DEC).key).toBe('summer');
  expect(seasonNow({ muted: false, seasons: { south: true, off: true } }, DEC).key).toBe('summer');
  expect(seasonNow({ muted: false, seasons: { off: true } }, DEC).key).toBe('winter');
  expect(seasonNow({ muted: false }, DEC)).toBe(SEASONS[3]);
  expect(seasonLook({ muted: false }, DEC)).toBe('winter');
  expect(seasonLook({ muted: false, seasons: { south: true } }, DEC)).toBe('summer');
  expect(seasonLook({ muted: false, seasons: { south: true, off: true } }, DEC)).toBeUndefined();
  expect(seasonLook(undefined, DEC)).toBeUndefined();
  expect(seasonMode({ muted: false })).toBe('north');
  expect(seasonMode({ muted: false, seasons: { south: true } })).toBe('south');
  expect(seasonMode({ muted: false, seasons: { south: true, off: true } })).toBe('off');
  // An explicit offset decides the local month: 2026-03-01 00:30 local at UTC+10 is still February in UTC.
  const t = Date.UTC(2026, 1, 28, 14, 30);
  expect(seasonNow({ muted: false }, t, -600).key).toBe('spring');
  expect(seasonNow({ muted: false }, t, 0).key).toBe('winter');
});

test('setSeasons north, south and off store the flags as the spec says, keep the rest of settings, and set season silently unless off', () => {
  const base = { ...coopAt(entry(1)), settings: { muted: true, lastBackupAt: 5, comfort: { big: true } } };
  const south = ok(setSeasons(base, 'south', DEC, 0));
  expect(south.settings).toEqual({ muted: true, lastBackupAt: 5, comfort: { big: true }, seasons: { south: true, off: false } });
  expect(south.season).toBe(2);
  const off = ok(setSeasons(south, 'off', mid(5), 0));
  expect(off.settings.seasons).toEqual({ south: true, off: true });
  expect(off.season).toBe(2);
  const north = ok(setSeasons(off, 'north', DEC, 0));
  expect(north.settings).toEqual({ muted: true, lastBackupAt: 5, comfort: { big: true }, seasons: { south: false, off: false } });
  expect(north.season).toBe(4);
  const offFresh = ok(setSeasons(base, 'off', DEC, 0));
  expect(offFresh.settings.seasons).toEqual({ off: true });
  expect(offFresh).not.toHaveProperty('season');
  // No pet advances and no diary line is written.
  for (const c of [south, off, north, offFresh]) expect(c.pets).toBe(base.pets);
});

test('noteSeason sets season silently on first sight and returns the coop itself when nothing changed', () => {
  const c = coopAt(entry(1));
  expect(c).not.toHaveProperty('season');
  const first = noteSeason(c, SPRING, 0);
  expect(first.season).toBe(1);
  expect(first.pets).toBe(c.pets);
  expect(noteSeason(first, SPRING + DAY, 0)).toBe(first);
});

test('noteSeason on a change writes one k 18 entry with the new id to home coop pets only, not to pets away, in the meadow or run away', () => {
  const away = { id: 'x' } as unknown as Expedition;
  const c = { ...coopAt(entry(1), entry(2, { place: 'meadow' }), entry(3, { away }), entry(4, { ranAwayAt: SPRING - DAY }), entry(5)), season: 4 };
  const out = noteSeason(c, SPRING, 0);
  expect(out.season).toBe(1);
  const ids = Object.keys(c.pets).sort();
  const written = ids.map((id) => k18(out.pets[id]!));
  expect(written[0]).toEqual([{ at: SPRING, k: DK.season, a: 1 }]);
  expect(written[4]).toEqual([{ at: SPRING, k: DK.season, a: 1 }]);
  for (const i of [1, 2, 3]) {
    expect(written[i]).toEqual([]);
    expect(out.pets[ids[i]!]).toBe(c.pets[ids[i]!]);
  }
});

test('noteSeason writes one line per real change: W to S writes, S back to W and W to S again are silent, a full year forward writes four', () => {
  const W = mid(1);
  const S = mid(3);
  const c = noteSeason(coopAt(entry(1)), W, 0);
  expect(c.season).toBe(4);
  const s1 = noteSeason(c, S, 0);
  const pid = Object.keys(c.pets)[0]!;
  expect(k18(s1.pets[pid]!)).toEqual([{ at: S, k: DK.season, a: 1 }]);
  // Once: the marker moved in the same write.
  expect(noteSeason(s1, S + DAY, 0)).toBe(s1);
  // A step back to the previous season moves the marker without writing.
  const w2 = noteSeason(s1, W + 2 * DAY, 0);
  expect(w2.season).toBe(4);
  expect(w2.pets).toBe(s1.pets);
  // Forward again: the pet's newest season line already names spring, so nothing is written.
  const s2 = noteSeason(w2, S + DAY, 0);
  expect(s2.season).toBe(1);
  expect(k18(s2.pets[pid]!)).toEqual([{ at: S, k: DK.season, a: 1 }]);
  // A real year forward: summer, autumn, winter, spring.
  let y = s2;
  for (const m of [6, 9, 12, 15]) y = noteSeason(y, Date.UTC(2026, m, 15, 12), 0);
  expect(y.season).toBe(1);
  expect(k18(y.pets[pid]!).map((d) => d.a)).toEqual([1, 2, 3, 4, 1]);
});

test('noteSeason skips only the pets whose newest season line already names the new season', () => {
  const named = entry(1, { diary: [{ at: SPRING - 2 * DAY, k: DK.season, a: 4 }, { at: SPRING - DAY, k: DK.season, a: 1 }] });
  const older = entry(2, { diary: [{ at: SPRING - 2 * DAY, k: DK.season, a: 1 }, { at: SPRING - DAY, k: DK.season, a: 4 }] });
  const c = { ...coopAt(named, older), season: 4 };
  const out = noteSeason(c, SPRING, 0);
  expect(out.season).toBe(1);
  expect(out.pets[named.pet.id]).toBe(c.pets[named.pet.id]);
  expect(k18(out.pets[older.pet.id]!).map((d) => d.a)).toEqual([1, 4, 1]);
});

test('noteSeason does nothing when off or while the sitter is on, and writes on the first tick after', () => {
  const c = { ...coopAt(entry(1)), season: 4 };
  const off = { ...c, settings: { ...c.settings, seasons: { off: true } } };
  expect(noteSeason(off, SPRING, 0)).toBe(off);
  const sat = { ...c, sitter: { since: SPRING - DAY } };
  expect(noteSeason(sat, SPRING, 0)).toBe(sat);
  const { sitter: _s, ...back } = sat;
  void _s;
  const out = noteSeason(back, SPRING + DAY, 0);
  expect(out.season).toBe(1);
  expect(k18(Object.values(out.pets)[0]!)).toEqual([{ at: SPRING + DAY, k: DK.season, a: 1 }]);
});

test('switching hemisphere through setSeasons, then noteSeason, writes no diary entry', () => {
  const c = noteSeason(coopAt(entry(1)), DEC, 0);
  expect(c.season).toBe(4);
  const south = ok(setSeasons(c, 'south', DEC, 0));
  expect(south.season).toBe(2);
  expect(noteSeason(south, DEC, 0)).toBe(south);
  const offed = ok(setSeasons(south, 'off', DEC, 0));
  const north = ok(setSeasons(offed, 'north', DEC, 0));
  expect(noteSeason(north, DEC, 0)).toBe(north);
  expect(k18(Object.values(north.pets)[0]!)).toEqual([]);
});

test('seasonTreat is stable for a coop and day and true on roughly a quarter of 400 days', () => {
  expect(TUNING.seasonTreatChance).toBe(0.25);
  const id = 'c0ffee00';
  let hits = 0;
  for (let d = 20000; d < 20400; d++) {
    const v = seasonTreat(id, d);
    expect(seasonTreat(id, d)).toBe(v);
    if (v) hits++;
  }
  expect(hits).toBeGreaterThan(70);
  expect(hits).toBeLessThan(130);
});

test('seasonDecor is stable for a coop and day and true on roughly a tenth of 600 days', () => {
  expect(TUNING.seasonDecorChance).toBe(0.1);
  const id = 'c0ffee00';
  let hits = 0;
  let differs = 0;
  for (let d = 20000; d < 20600; d++) {
    const v = seasonDecor(id, d);
    expect(seasonDecor(id, d)).toBe(v);
    expect(seasonDecor('C0FFEE00', d)).toBe(v);
    if (v) hits++;
    if (v !== seasonTreat(id, d) && v) differs++;
  }
  expect(hits).toBeGreaterThan(35);
  expect(hits).toBeLessThan(90);
  // Its own hash label: not the season-treat days.
  expect(differs).toBeGreaterThan(0);
});
