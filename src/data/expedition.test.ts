import { describe, expect, it } from 'vitest';
import { BASIC_FOOD_ID, CONTENT_TABLES, FEARS, FOODS, SPECIES, TRAITS } from './index';
import { getPlace, PLACES } from './places';
import { TRINKETS } from './trinkets';
import {
  ASIDES, ENCOUNTERS, FEAR_LINES, FIND_LINES, FOUND_LINES, HOME_LINES, NOTE_LINES, SEARCH_LINES, fillStory,
} from './stories';
import { EXP_TRAIT_EFFECTS, PLACE_TUNING } from './tuning';

const LEAD = { 'mossy-woods': 'speed', 'crystal-caves': 'wits', 'cloud-peaks': 'brawn', 'sunken-shore': 'charm', 'old-orchard': 'brawn' } as const;
const fearKeys = new Set(FEARS.map((f) => f.key));

describe('expedition content', () => {
  it('places and trinkets are in the content tables', () => {
    expect(CONTENT_TABLES.places).toBeDefined();
    expect(CONTENT_TABLES.trinkets).toBeDefined();
    expect(PLACES.length).toBeGreaterThanOrEqual(5);
    expect(TRINKETS.length).toBeGreaterThanOrEqual(20);
  });

  it('every place has tuning, 6 encounters, 2 hazard encounters matching its hazards, and its 4 trinkets point back at it', () => {
    for (const p of PLACES) {
      expect(getPlace(p.id)).toBe(p);
      expect(PLACE_TUNING[p.key]).toBeDefined();
      const enc = ENCOUNTERS[p.key];
      expect(enc).toHaveLength(6);
      expect(enc.filter((e) => e.stat === LEAD[p.key]).length).toBeGreaterThanOrEqual(3);
      const fearEnc = enc.filter((e) => e.fearKey !== undefined);
      expect(fearEnc.map((e) => e.fearKey).sort()).toEqual([...p.hazards].sort());
      expect(p.trinkets).toHaveLength(4);
      for (const tid of p.trinkets) expect(TRINKETS.find((t) => t.id === tid)?.placeId).toBe(p.id);
      expect(TRINKETS.filter((t) => t.placeId === p.id)).toHaveLength(4);
    }
  });

  it('every hazard is a FEARS key, and all 8 fears are covered across places', () => {
    const covered = new Set<string>();
    for (const p of PLACES) for (const h of p.hazards) { expect(fearKeys.has(h)).toBe(true); covered.add(h); }
    expect(covered.size).toBe(8);
    for (const f of FEARS) expect(FEAR_LINES[f.key], f.key).toBeTruthy();
  });

  it('egg pools use known species, each species 1-12 appears in at least one pool, and food pools use non-basic foods', () => {
    const seen = new Set<number>();
    for (const t of Object.values(PLACE_TUNING)) {
      for (const [sid, w] of t.eggs) {
        expect(SPECIES.find((s) => s.id === sid), `species ${sid}`).toBeDefined();
        expect(w).toBeGreaterThan(0);
        seen.add(sid);
      }
      for (const [fid, w] of t.foods) {
        const f = FOODS.find((x) => x.id === fid);
        expect(f, `food ${fid}`).toBeDefined();
        expect(f?.basic).toBe(false);
        expect(fid).not.toBe(BASIC_FOOD_ID);
        expect(w).toBeGreaterThan(0);
      }
    }
    for (let i = 1; i <= 12; i++) expect(seen.has(i), `species ${i}`).toBe(true);
  });

  it('every rollable trait has an aside, and every EXP_TRAIT_EFFECTS key is a trait key', () => {
    for (const t of TRAITS.filter((x) => x.rollable)) expect(ASIDES[t.key], t.key).toBeTruthy();
    const keys = new Set(TRAITS.map((t) => t.key));
    for (const k of Object.keys(EXP_TRAIT_EFFECTS)) expect(keys.has(k), k).toBe(true);
    for (const k of Object.keys(ASIDES)) expect(keys.has(k), k).toBe(true);
  });

  it('story lists meet their minimum sizes', () => {
    expect(FIND_LINES.egg.length).toBeGreaterThanOrEqual(3);
    expect(FIND_LINES.trinket.length).toBeGreaterThanOrEqual(3);
    expect(FIND_LINES.consolation.length).toBeGreaterThanOrEqual(3);
    expect(HOME_LINES.normal.length).toBeGreaterThanOrEqual(3);
    expect(HOME_LINES.early.length).toBeGreaterThanOrEqual(3);
    expect(SEARCH_LINES.length).toBeGreaterThanOrEqual(4);
    expect(FOUND_LINES.length).toBeGreaterThanOrEqual(3);
    expect(NOTE_LINES.length).toBeGreaterThanOrEqual(6);
  });

  it('fillStory fills every placeholder', () => {
    const vars = { name: 'Pip', place: 'Mossy Woods', fear: 'Bugs', food: 'Glowberry', trinket: 'Acorn Cap', species: 'Fox', trait: 'brave' };
    const templates: string[] = [
      ...Object.values(ENCOUNTERS).flatMap((l) => l.flatMap((e) => [e.win, e.lose])),
      ...Object.values(ASIDES), ...Object.values(FEAR_LINES),
      ...FIND_LINES.egg, ...FIND_LINES.trinket, ...FIND_LINES.consolation,
      ...HOME_LINES.normal, ...HOME_LINES.early,
      ...SEARCH_LINES, ...FOUND_LINES, ...NOTE_LINES,
    ];
    expect(templates.length).toBeGreaterThan(80);
    for (const raw of templates) {
      const out = fillStory(raw, vars);
      expect(out, raw).not.toMatch(/[{}]/);
    }
    expect(fillStory('{name} at {place}', vars)).toBe('Pip at Mossy Woods');
  });

  it('durations are 15 min, 45 min, 90 min and 3 h', () => {
    expect(PLACE_TUNING['mossy-woods'].durationMs).toBe(15 * 60_000);
    expect(PLACE_TUNING['sunken-shore'].durationMs).toBe(45 * 60_000);
    expect(PLACE_TUNING['crystal-caves'].durationMs).toBe(90 * 60_000);
    expect(PLACE_TUNING['cloud-peaks'].durationMs).toBe(3 * 3_600_000);
  });
});
