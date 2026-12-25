import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/content-ids.v1.json';
import { BOND_LINES, GOALS, CONTENT_TABLES, DISHES, ENCOUNTERS, ENCOUNTER_PROMPTS, KITCHEN_GAMES, NAME_SUGGESTIONS, PALETTE, PLACE_TUNING, RECIPES, ROLE_ORDER, SPECIES, TRAITS } from './index';
import { TEAM_LINES } from './index';
import { HATS, getHat } from './index';
import { ACHIEVEMENTS, getAchievement } from './index';
import { FESTIVALS, FESTIVAL_CYCLE, FESTIVAL_EPOCH_WEEK, getFestival } from './index';
import { CLASSIC_DISHES, CLASSIC_DISH_IDS, CLASSIC_FOODS, CLASSIC_FOOD_IDS, FOODS, HIDEOUT_PLACE_IDS, PLACES, SEASONS, TRINKETS, TRINKET_PERKS, getSeason, seasonOfFood, seasonOfTrinket } from './index';
import { DECOR, YARD_SLOTS, getDecor, decorOfPlace, decorOfSeason, isStarterDecor, DECOR_FIND_LINE, fillStory, withArticle } from './index';
import { TALLY_KEY } from '../store/save';
import { EXPEDITION_ICONS } from '../render/expeditionArt';

describe('content tables', () => {
  it('every shipped id still exists with the same key', () => {
    for (const [table, id, key] of fixture as [string, number, string][]) {
      const rows = CONTENT_TABLES[table] ?? [];
      expect(CONTENT_TABLES[table], `table ${table}`).toBeDefined();
      expect(rows.some((r) => r.id === id && r.key === key), `${table} ${id} ${key}`).toBe(true);
    }
  });

  it('ids are unique within each table', () => {
    for (const [table, rows] of Object.entries(CONTENT_TABLES)) {
      expect(new Set(rows.map((r) => r.id)).size, table).toBe(rows.length);
      expect(new Set(rows.map((r) => r.key)).size, `${table} keys`).toBe(rows.length);
    }
  });

  it('palette has exactly 16 colours and every form colour is 0..15', () => {
    expect(PALETTE).toHaveLength(16);
    for (const s of SPECIES) {
      for (const f of s.forms) {
        for (const role of ROLE_ORDER) {
          const c = f.colors[role];
          expect(Number.isInteger(c) && c >= 0 && c <= 15, `${s.key}/${f.key}/${role}`).toBe(true);
        }
      }
    }
  });

  it('each species has ≥ 2 normal forms, ≥ 1 rare form, and pattern 0 is none', () => {
    for (const s of SPECIES) {
      expect(s.forms.filter((f) => !f.rare).length).toBeGreaterThanOrEqual(2);
      expect(s.forms.filter((f) => f.rare).length).toBeGreaterThanOrEqual(1);
      expect(s.patterns[0]).toMatchObject({ id: 0, key: 'none' });
    }
  });

  it('registers the Kitchen tables', () => {
    expect(CONTENT_TABLES.dishes).toBe(DISHES);
    expect(CONTENT_TABLES.kitchenGames).toBe(KITCHEN_GAMES);
  });

  it('registers the encounter prompts, one per encounter', () => {
    expect(CONTENT_TABLES.encounterPrompts).toBe(ENCOUNTER_PROMPTS);
    const keys = Object.values(ENCOUNTERS).flat().map((d) => d.key);
    expect(keys).toHaveLength(30);
    expect(ENCOUNTER_PROMPTS.map((r) => r.key).sort()).toEqual([...keys].sort());
    for (const r of ENCOUNTER_PROMPTS) expect(r.text.length).toBeGreaterThan(0);
  });

  it('registers the 13 daily goals', () => {
    expect(CONTENT_TABLES.goals).toBe(GOALS);
    expect(GOALS.map((g) => g.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    for (const g of GOALS) expect(g.need).toBeGreaterThan(0);
  });

  it('registers the first 12 hats exactly as the spec table: ids 1-12, keys, names, spots; starters 1, 2 and 3', () => {
    expect(CONTENT_TABLES.hats).toBe(HATS);
    expect(HATS.slice(0, 12).map((h) => [h.id, h.key, h.name, h.spot])).toEqual([
      [1, 'party-hat', 'Party Hat', 'head'],
      [2, 'daisy', 'Daisy Clip', 'head'],
      [3, 'bandana', 'Bandana', 'neck'],
      [4, 'top-hat', 'Top Hat', 'head'],
      [5, 'nightcap', 'Nightcap', 'head'],
      [6, 'crown', 'Little Crown', 'head'],
      [7, 'chef-hat', "Chef's Hat", 'head'],
      [8, 'explorer-hat', "Explorer's Hat", 'head'],
      [9, 'big-bow', 'Big Bow', 'head'],
      [10, 'scarf', 'Snug Scarf', 'neck'],
      [11, 'bow-tie', 'Bow Tie', 'neck'],
      [12, 'star-hat', 'Star Hat', 'head'],
    ]);
    expect(HATS.filter((h) => h.starter).map((h) => h.id)).toEqual([1, 2, 3]);
    expect(new Set(HATS.map((h) => h.id)).size).toBe(HATS.length);
    expect(new Set(HATS.map((h) => h.key)).size).toBe(HATS.length);
    for (const h of HATS) expect(Object.keys(h).sort(), h.key).toEqual(h.starter ? ['id', 'key', 'name', 'spot', 'starter'] : ['id', 'key', 'name', 'spot']);
    expect(getHat(6)).toBe(HATS[5]);
    expect(getHat(0)).toBeUndefined();
  });

  it('appends seasonal hats 21-22 exactly as the seasons spec table: keys, names, spots, no starter', () => {
    expect(HATS.slice(20, 22).map((h) => [h.id, h.key, h.name, h.spot])).toEqual([
      [21, 'bobble-hat', 'Bobble Hat', 'head'],
      [22, 'apple-cap', 'Apple Cap', 'head'],
    ]);
    for (const h of HATS.slice(20, 22)) expect(Object.keys(h).sort(), h.key).toEqual(['id', 'key', 'name', 'spot']);
  });

  it('appends festival hats 13-20 exactly as the festivals spec table: keys, names, spots, no starter', () => {
    expect(HATS.slice(12, 20).map((h) => [h.id, h.key, h.name, h.spot])).toEqual([
      [13, 'cherry-clip', 'Cherry Clip', 'head'],
      [14, 'acorn-cap', 'Acorn Cap', 'head'],
      [15, 'rosette', 'Rosette', 'neck'],
      [16, 'propeller-cap', 'Propeller Cap', 'head'],
      [17, 'flower-crown', 'Flower Crown', 'head'],
      [18, 'locket', 'Heart Locket', 'neck'],
      [19, 'sun-hat', 'Sun Hat', 'head'],
      [20, 'moon-clip', 'Moon Clip', 'head'],
    ]);
    for (const h of HATS.slice(12, 20)) expect(Object.keys(h).sort(), h.key).toEqual(['id', 'key', 'name', 'spot']);
  });

  it('registers the first 22 achievements exactly as the spec table, every hat id is a HATS id, and no hat is the reward of two achievements', () => {
    expect(CONTENT_TABLES.achievements).toBe(ACHIEVEMENTS);
    expect(ACHIEVEMENTS.slice(0, 22).map((a) => [a.id, a.key, a.group, a.title, a.how, a.metric, a.need, a.hat ?? null])).toEqual([
      [1, 'first-medal', 'play', 'Medal Winner', 'Win a medal in any game', 'medals', 1, null],
      [2, 'game-fan', 'play', 'Game Fan', 'Play 25 games', 'tally.game', 25, null],
      [3, 'gold-star', 'play', 'Gold Star', 'Win 5 gold medals in games', 'golds', 5, 12],
      [4, 'gentle-paws', 'care', 'Gentle Paws', 'Pat your pets 50 times', 'tally.pat', 50, 9],
      [5, 'sandman', 'care', 'Sandman', 'Tuck in a sleeping pet 10 times', 'tally.tuck', 10, 5],
      [6, 'best-friend', 'care', 'Best Friend', 'Become Best Friends with a pet', 'bondBest', 1, 10],
      [7, 'proud-keeper', 'care', 'Proud Keeper', 'Raise 3 pets to adults', 'adults', 3, null],
      [8, 'explorer', 'trip', 'Explorer', 'Send pets exploring 10 times', 'tally.trip', 10, 8],
      [9, 'trusty-guide', 'trip', 'Trusty Guide', 'Help your pets 25 times on trips', 'tally.choice', 25, null],
      [10, 'collector', 'trip', 'Collector', 'Find 6 different trinkets', 'trinkets', 6, null],
      [11, 'team-player', 'trip', 'Team Player', "Go on a team trip with a friend's pet", 'teamTrips', 1, null],
      [12, 'head-chef', 'kitchen', 'Head Chef', 'Cook 10 dishes', 'tally.cook', 10, 7],
      [13, 'treat-fairy', 'kitchen', 'Treat Fairy', 'Give your pets 15 treats', 'tally.treat', 15, null],
      [14, 'kitchen-star', 'kitchen', 'Kitchen Star', 'Win a gold medal in a Kitchen game', 'kitchenGolds', 1, null],
      [15, 'scrapper', 'spar', 'Scrapper', 'Win 10 spars', 'sparWins', 10, null],
      [16, 'climber', 'spar', 'Climber', 'Reach the Acorn tier of the Spar League', 'leagueTier', 4, null],
      [17, 'league-champion', 'spar', 'League Champion', 'Become a Spar League champion', 'champions', 1, 6],
      [18, 'game-night-hero', 'spar', 'Game Night Hero', 'Win a Game night', 'trophies', 1, null],
      [19, 'social-butterfly', 'friends', 'Social Butterfly', "Spar 5 different friends' pets", 'rivals', 5, 11],
      [20, 'generous-heart', 'friends', 'Generous Heart', 'Send 3 gifts', 'giftsMade', 3, null],
      [21, 'naturalist', 'friends', 'Naturalist', 'Meet 12 different species', 'species', 12, 4],
      [22, 'matchmaker', 'friends', 'Matchmaker', 'Find 3 secret hybrids', 'secrets', 3, null],
    ]);
    for (const a of ACHIEVEMENTS.slice(0, 25)) {
      expect(Object.keys(a).sort(), a.key).toEqual(a.hat === undefined
        ? ['group', 'how', 'id', 'key', 'metric', 'need', 'title'] : ['group', 'hat', 'how', 'id', 'key', 'metric', 'need', 'title']);
      if (a.hat !== undefined) expect(getHat(a.hat), a.key).toBeDefined();
    }
    for (const h of HATS) expect(ACHIEVEMENTS.filter((a) => a.hat === h.id).length, h.key).toBeLessThanOrEqual(1);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(new Set(ACHIEVEMENTS.map((a) => a.key)).size).toBe(ACHIEVEMENTS.length);
    for (const h of HATS.slice(0, 12).filter((x) => !x.starter)) expect(ACHIEVEMENTS.slice(0, 22).filter((a) => a.hat === h.id), h.key).toHaveLength(1);
    expect(ACHIEVEMENTS.some((a) => a.hat !== undefined && getHat(a.hat)!.starter === true)).toBe(false);
    expect(getAchievement(8)).toBe(ACHIEVEMENTS[7]);
    expect(getAchievement(0)).toBeUndefined();
  });

  it('registers the 8 festivals exactly as the spec table: ids, keys, names, blurbs, steps (event, need, text) and hats', () => {
    expect(CONTENT_TABLES.festivals).toBe(FESTIVALS);
    expect(FESTIVALS.map((f) => [f.id, f.key, f.name, f.blurb, f.steps.map((s) => [s.event, s.need, s.text]), f.hat])).toEqual([
      [1, 'kitchen-fair', 'Kitchen Fair', 'Aprons on! The coop is cooking up a storm this week.',
        [['gather', 4, 'Gather in the Kitchen 4 times'], ['cook', 2, 'Cook 2 dishes'], ['treat', 3, 'Give your pets 3 treats']], 13],
      [2, 'trail-parade', 'Trail Parade', "Maps out and boots on: it's a week for exploring.",
        [['trip', 3, 'Send pets exploring 3 times'], ['choice', 3, 'Help your pets 3 times on trips'], ['feed', 5, 'Feed your pets 5 times']], 14],
      [3, 'spar-cup', 'Spar Cup', 'Friendly spars all week, with a rosette for the keenest.',
        [['spar', 4, 'Finish 4 spars'], ['spar-win', 2, 'Win 2 spars'], ['pat', 5, 'Pat your pets 5 times']], 15],
      [4, 'games-gala', 'Games Gala', 'Games on every table. Who will take home a medal?',
        [['game', 6, 'Play 6 games'], ['game-medal', 2, 'Get a medal score 2 times'], ['ball', 3, 'Play ball 3 times']], 16],
      [5, 'snuggle-festival', 'Snuggle Festival', 'A slow, cozy week of cuddles, snacks and early nights.',
        [['feed', 8, 'Feed your pets 8 times'], ['pat', 10, 'Pat your pets 10 times'], ['tuck', 2, 'Tuck in a sleeping pet 2 times']], 17],
      [6, 'friendship-feast', 'Friendship Feast', 'Share a treat, spar a friend and give out pats.',
        [['treat', 2, 'Give your pets 2 treats'], ['spar', 3, 'Finish 3 spars'], ['pat', 6, 'Pat your pets 6 times']], 18],
      [7, 'meadow-picnic', 'Meadow Picnic', 'Blankets on the grass, snacks in the basket and a ball to chase.',
        [['feed', 5, 'Feed your pets 5 times'], ['gather', 3, 'Gather in the Kitchen 3 times'], ['ball', 4, 'Play ball 4 times']], 19],
      [8, 'starry-night', 'Starry Night', 'Lanterns up! Late games under the stars, then off to bed.',
        [['game', 4, 'Play 4 games'], ['choice', 2, 'Help your pets 2 times on trips'], ['tuck', 3, 'Tuck in a sleeping pet 3 times']], 20],
    ]);
    for (const f of FESTIVALS) {
      expect(Object.keys(f).sort(), f.key).toEqual(['blurb', 'hat', 'id', 'key', 'name', 'steps']);
      for (const s of f.steps) expect(Object.keys(s).sort(), f.key).toEqual(['event', 'need', 'text']);
    }
    expect(getFestival(5)).toBe(FESTIVALS[4]);
    expect(getFestival(0)).toBeUndefined();
    expect(getFestival(9)).toBeUndefined();
  });

  it('every festival step event is a GoalEvent used by GOALS, the three events of a festival differ, and needs are 1 to 20', () => {
    const events = new Set(GOALS.map((g) => g.event));
    for (const f of FESTIVALS) {
      expect(f.steps, f.key).toHaveLength(3);
      expect(new Set(f.steps.map((s) => s.event)).size, f.key).toBe(3);
      for (const s of f.steps) {
        expect(events.has(s.event), `${f.key} ${s.event}`).toBe(true);
        expect(Number.isInteger(s.need) && s.need >= 1 && s.need <= 20, `${f.key} ${s.event}`).toBe(true);
      }
    }
    // 'festival' is the tally key of finished festivals, so no goal event may take that name.
    expect(events.has('festival' as never)).toBe(false);
  });

  it('FESTIVAL_CYCLE is a permutation of the festival ids and FESTIVAL_EPOCH_WEEK is 2973', () => {
    expect(FESTIVAL_CYCLE).toEqual([5, 1, 4, 2, 7, 3, 6, 8]);
    expect([...FESTIVAL_CYCLE].sort((a, b) => a - b)).toEqual(FESTIVALS.map((f) => f.id).sort((a, b) => a - b));
    expect(FESTIVAL_EPOCH_WEEK).toBe(2973);
  });

  it('festival hats are HATS 13-20, each the prize of exactly one festival and of no achievement', () => {
    expect(FESTIVALS.map((f) => f.hat).sort((a, b) => a - b)).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    for (const h of HATS.slice(12, 20)) {
      expect(FESTIVALS.filter((f) => f.hat === h.id), h.key).toHaveLength(1);
      expect(ACHIEVEMENTS.filter((a) => a.hat === h.id), h.key).toHaveLength(0);
      expect(h.starter, h.key).toBeUndefined();
    }
  });

  it('appends achievement 23 festival-fan exactly as the spec table', () => {
    expect(ACHIEVEMENTS.slice(22, 23).map((a) => [a.id, a.key, a.group, a.title, a.how, a.metric, a.need, a.hat ?? null])).toEqual([
      [23, 'festival-fan', 'play', 'Festival Fan', 'Finish 4 festivals', 'festivals', 4, null],
    ]);
    expect(Object.keys(getAchievement(23)!).sort()).toEqual(['group', 'how', 'id', 'key', 'metric', 'need', 'title']);
  });

  it('no festival name, blurb or step text says "recipe"', () => {
    for (const f of FESTIVALS) {
      for (const t of [f.name, f.blurb, ...f.steps.map((s) => s.text)]) expect(t.toLowerCase(), f.key).not.toContain('recipe');
    }
  });

  it('no achievement title or how-to says "recipe"', () => {
    for (const a of ACHIEVEMENTS) {
      expect(a.title.toLowerCase(), a.key).not.toContain('recipe');
      expect(a.how.toLowerCase(), a.key).not.toContain('recipe');
    }
  });

  it('registers the team lines: unique ids and keys, ≥4 asides and ≥3 homes, each with {name} and {friend}', () => {
    expect(CONTENT_TABLES.teamLines).toBe(TEAM_LINES);
    expect(new Set(TEAM_LINES.map((l) => l.id)).size).toBe(TEAM_LINES.length);
    expect(new Set(TEAM_LINES.map((l) => l.key)).size).toBe(TEAM_LINES.length);
    expect(TEAM_LINES.filter((l) => l.kind === 'aside').length).toBeGreaterThanOrEqual(4);
    expect(TEAM_LINES.filter((l) => l.kind === 'home').length).toBeGreaterThanOrEqual(3);
    for (const l of TEAM_LINES) {
      expect(l.text, l.key).toContain('{name}');
      expect(l.text, l.key).toContain('{friend}');
      expect(['aside', 'home']).toContain(l.kind);
    }
  });

  it('pins the team lines exactly: they freeze at v0.14.0 and only ever grow', () => {
    expect(TEAM_LINES.map((l) => [l.id, l.key, l.kind, l.text])).toEqual([
      [1, 'aside1', 'aside', '{name} and {friend} took turns leading the way through the {place}.'],
      [2, 'aside2', 'aside', '{friend} showed {name} a snack spot only a good friend would share.'],
      [3, 'aside3', 'aside', '{name} and {friend} sat side by side for a little rest in the {place}.'],
      [4, 'aside4', 'aside', '{friend} waited for {name} at the tricky bit, then they crossed together.'],
      [5, 'aside5', 'aside', '{name} told {friend} all about the coop, and {friend} listened.'],
      [6, 'home1', 'home', '{name} waved goodbye to {friend} and trotted home, full of stories.'],
      [7, 'home2', 'home', '{name} and {friend} walked back from the {place} together, then went their own ways home.'],
      [8, 'home3', 'home', '{name} came home a little tired and very happy, still thinking of {friend}.'],
    ]);
  });

  it('registers the Bond lines', () => {
    expect(CONTENT_TABLES.bondLines).toBe(BOND_LINES);
  });

  it('covers recipes and the eight hybrids, each with 3 normal forms, a rare fourth, and 3 patterns', () => {
    expect(CONTENT_TABLES.recipes).toBe(RECIPES);
    const hybrids = SPECIES.filter((s) => s.kind === 'hybrid');
    expect(hybrids).toHaveLength(8);
    for (const h of hybrids) {
      expect(h.forms.map((f) => [f.id, f.rare]), h.key).toEqual([[1, false], [2, false], [3, false], [4, true]]);
      expect(h.patterns.map((p) => p.id), h.key).toEqual([0, 1, 2, 3]);
      expect(CONTENT_TABLES[`forms.${h.key}`], h.key).toBe(h.forms);
      expect(CONTENT_TABLES[`patterns.${h.key}`], h.key).toBe(h.patterns);
      for (const f of h.forms) {
        expect([0, 1], `${h.key}/${f.key} outline`).toContain(f.colors.outline);
        if (f.rare) expect([13, 15], `${h.key}/${f.key} main`).toContain(f.colors.main);
      }
    }
  });

  it("hybrids are not starters and in no place's egg pool", () => {
    const hybrids = SPECIES.filter((s) => s.kind === 'hybrid');
    const hybridIds = hybrids.map((s) => s.id);
    expect(hybridIds.length).toBeGreaterThan(0);
    for (const s of hybrids) expect(s.starter, s.key).toBe(false);
    for (const [place, t] of Object.entries(PLACE_TUNING)) {
      expect(t.eggs.length, place).toBeGreaterThan(0);
      for (const [speciesId] of t.eggs) expect(hybridIds, `${place} egg ${speciesId}`).not.toContain(speciesId);
    }
  });

  it('name suggestions use only the charset and are ≤ 12 chars', () => {
    expect(NAME_SUGGESTIONS.length).toBeGreaterThanOrEqual(60);
    for (const n of NAME_SUGGESTIONS) {
      expect(n, n).toMatch(/^[A-Za-z0-9 -]{1,12}$/);
    }
  });

  it('trait needsMul stays within 0.7..1.3 and at most two needs', () => {
    for (const t of TRAITS) {
      const v = Object.values(t.needsMul ?? {});
      expect(v.length).toBeLessThanOrEqual(2);
      for (const m of v) expect(m).toBeGreaterThanOrEqual(0.7);
      for (const m of v) expect(m).toBeLessThanOrEqual(1.3);
    }
  });

  it('registers the 4 seasons exactly as the spec table: ids, keys, names, food, dish, trinket, diary and orchard lines', () => {
    expect(CONTENT_TABLES.seasons).toBe(SEASONS);
    expect(SEASONS.map((s) => [s.id, s.key, s.name, s.food, s.dish, s.trinket, s.diary, s.orchard])).toEqual([
      [1, 'spring', 'Spring', 11, 8, 17, 'The blossoms are out!', '{name} danced under the apple blossom.'],
      [2, 'summer', 'Summer', 12, 9, 18, 'Summer is here!', '{name} napped in the shade of the apple trees.'],
      [3, 'autumn', 'Autumn', 13, 10, 19, 'The leaves are turning!', '{name} crunched through a pile of red leaves.'],
      [4, 'winter', 'Winter', 14, 11, 20, 'The first snow!', '{name} left tiny tracks in the snow between the bare trees.'],
    ]);
    expect(getSeason(4)?.key).toBe('winter');
    expect(getSeason(0)).toBeUndefined();
    expect(seasonOfTrinket(19)?.key).toBe('autumn');
    expect(seasonOfTrinket(16)).toBeUndefined();
    expect(seasonOfFood(11)?.key).toBe('spring');
    expect(seasonOfFood(10)).toBeUndefined();
  });

  it('each season food, dish and trinket exists, appears in one season only, and each seasonal dish uses its season food', () => {
    for (const col of ['food', 'dish', 'trinket'] as const) {
      expect(new Set(SEASONS.map((s) => s[col])).size, col).toBe(SEASONS.length);
    }
    for (const s of SEASONS) {
      expect(FOODS.some((f) => f.id === s.food), s.key).toBe(true);
      expect(TRINKETS.some((t) => t.id === s.trinket), s.key).toBe(true);
      const dish = DISHES.find((d) => d.id === s.dish);
      expect(dish, s.key).toBeDefined();
      expect(dish!.ingredients[s.food] ?? 0, s.key).toBeGreaterThan(0);
    }
  });

  it('appends foods 11-14 and dishes 8-11 exactly as the spec tables; CLASSIC_FOOD_IDS is 1-10 and CLASSIC_DISH_IDS 1-7', () => {
    expect(FOODS.slice(11).map((f) => [f.id, f.key, f.name, f.basic, f.hunger, f.fun])).toEqual([
      [11, 'strawberry', 'Strawberry', false, 48, 14],
      [12, 'watermelon', 'Watermelon', false, 52, 13],
      [13, 'apple', 'Apple', false, 50, 12],
      [14, 'chestnut', 'Chestnut', false, 58, 9],
    ]);
    expect(DISHES.slice(7).map((d) => [d.id, d.key, d.name, d.ingredients, d.hearty])).toEqual([
      [8, 'strawberry-jam', 'Strawberry Jam', { 11: 2, 1: 1 }, false],
      [9, 'melon-cooler', 'Melon Cooler', { 12: 2, 10: 1 }, false],
      [10, 'apple-crumble', 'Apple Crumble', { 13: 2, 4: 1 }, false],
      [11, 'honey-chestnuts', 'Honey Chestnuts', { 14: 2, 3: 1 }, false],
    ]);
    expect(CLASSIC_FOOD_IDS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(CLASSIC_FOODS.map((f) => f.id)).toEqual([...CLASSIC_FOOD_IDS]);
    expect(CLASSIC_FOODS.every((f) => FOODS.includes(f))).toBe(true);
    expect(CLASSIC_DISH_IDS).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(CLASSIC_DISHES.map((d) => d.id)).toEqual([...CLASSIC_DISH_IDS]);
    expect(CLASSIC_DISHES.every((d) => DISHES.includes(d))).toBe(true);
  });

  it('appends place 5 old-orchard, its 6 encounters, prompts 25-30 and trinkets 17-20 with perks exactly as the spec tables; HIDEOUT_PLACE_IDS is still [1, 2, 3, 4]', () => {
    expect(PLACES.slice(4)).toEqual([
      { id: 5, key: 'old-orchard', name: 'Old Orchard', hazards: ['heights', 'bugs'], trinkets: [17, 18, 19, 20] },
    ]);
    expect(HIDEOUT_PLACE_IDS).toEqual([1, 2, 3, 4]);
    expect(ENCOUNTERS['old-orchard'].map((d) => [d.key, d.stat, d.fearKey ?? null, d.win, d.lose])).toEqual([
      ['windfall', 'brawn', null, '{name} rolled a giant windfall apple off the path with one big push.', '{name} pushed the giant apple, and it rolled right back.'],
      ['stuck-cart', 'brawn', null, '{name} heaved the wheelbarrow out of the mud. Squelch!', '{name} tugged at the wheelbarrow and sat down in the mud.'],
      ['apple-shake', 'brawn', null, '{name} shook the tree, and fruit came tumbling down.', '{name} shook the tree, and only one leaf fell. On their nose.'],
      ['scarecrow', 'charm', null, '{name} said hello to the old scarecrow, and a crow dropped them a gift.', '{name} waved at the scarecrow, and its hat fell off. Oops.'],
      ['tall-ladder', 'speed', 'heights', '{name} scampered up the ladder and back down before looking.', '{name} froze halfway up the ladder and came down one rung at a time.'],
      ['wasp-tree', 'wits', 'bugs', '{name} heard the buzzing early and took the long way round.', '{name} wandered under the buzzing tree and ran off, swatting.'],
    ]);
    expect(ENCOUNTER_PROMPTS.slice(24).map((r) => [r.id, r.key, r.text])).toEqual([
      [25, 'windfall', 'A giant windfall apple blocks the path. It will take a good shove.'],
      [26, 'stuck-cart', 'A wheelbarrow is stuck fast in the mud!'],
      [27, 'apple-shake', 'The best fruit hangs high. Maybe a big shake of the trunk?'],
      [28, 'scarecrow', 'An old scarecrow leans over the path. {name} wonders if it is friendly.'],
      [29, 'tall-ladder', 'A tall ladder leans on a tree. Up and down quick, before looking down!'],
      [30, 'wasp-tree', 'One tree is buzzing loudly. {name} needs a clever way round.'],
    ]);
    expect(TRINKETS.slice(16).map((t) => [t.id, t.key, t.name, t.placeId])).toEqual([
      [17, 'blossom-sprig', 'Blossom Sprig', 5],
      [18, 'firefly-jar', 'Firefly Jar', 5],
      [19, 'golden-leaf', 'Golden Leaf', 5],
      [20, 'tiny-mitten', 'Tiny Mitten', 5],
    ]);
    expect(TRINKET_PERKS.slice(16)).toEqual([
      { trinketId: 17, text: 'Spots eggs', effect: { eggChance: 0.05 } },
      { trinketId: 18, text: 'Sleeps better', effect: { sleepMul: 1.25 } },
      { trinketId: 19, text: 'Brings more food', effect: { extraFood: true } },
      { trinketId: 20, text: 'Tires slower', effect: { needsMul: { energy: 0.8 } } },
    ]);
    expect(EXPEDITION_ICONS).toContain('old-orchard');
  });

  it('only old-orchard has seasonWeight, and every season food is non-basic and in no PLACE_TUNING foods table', () => {
    for (const [key, t] of Object.entries(PLACE_TUNING)) {
      expect(t.seasonWeight !== undefined, key).toBe(key === 'old-orchard');
    }
    expect(PLACE_TUNING['old-orchard']).toEqual({
      durationMs: 1_800_000, encounters: 2, difficulty: 40, eggChance: 0.15, trinketChance: 0.3,
      eggs: [[8, 1], [7, 1], [11, 1]], foods: [[1, 2], [3, 2], [9, 1], [5, 1]], seasonWeight: 4,
    });
    const tableFoods = new Set(Object.values(PLACE_TUNING).flatMap((t) => t.foods.map(([id]) => id)));
    for (const s of SEASONS) {
      expect(FOODS.find((f) => f.id === s.food)!.basic, s.key).toBe(false);
      expect(tableFoods.has(s.food), s.key).toBe(false);
    }
  });

  it('no season, food, dish, place, encounter or prompt text says "recipe"', () => {
    const texts = [
      ...SEASONS.flatMap((s) => [s.name, s.diary, s.orchard]),
      ...FOODS.map((f) => f.name),
      ...DISHES.map((d) => d.name),
      ...PLACES.map((p) => p.name),
      ...Object.values(ENCOUNTERS).flat().flatMap((d) => [d.win, d.lose]),
      ...ENCOUNTER_PROMPTS.map((r) => r.text),
    ];
    for (const t of texts) expect(t.toLowerCase(), t).not.toContain('recipe');
  });
});

describe('seasonal achievements', () => {
  it('appends achievements 24 four-seasons and 25 orchard-keeper exactly as the seasons spec table; hats 21 and 22 are each the prize of one achievement', () => {
    expect(ACHIEVEMENTS.slice(23, 25).map((a) => [a.id, a.key, a.group, a.title, a.how, a.metric, a.need, a.hat ?? null])).toEqual([
      [24, 'four-seasons', 'kitchen', 'Four Seasons', 'Have all four seasonal foods at once', 'seasonFoods', 4, 21],
      [25, 'orchard-keeper', 'trip', 'Orchard Keeper', 'Find all four Old Orchard trinkets', 'seasonTrinkets', 4, 22],
    ]);
    for (const h of [21, 22]) expect(ACHIEVEMENTS.filter((a) => a.hat === h)).toHaveLength(1);
  });
});

describe('decor (v0.18.0)', () => {
  it('registers DECOR.slice(0, 20) exactly as the spec table: ids, keys, names, spots and sources', () => {
    expect(CONTENT_TABLES.decor).toBe(DECOR);
    expect(DECOR.slice(0, 20).map((d) => [d.id, d.key, d.name, d.spot, JSON.stringify(d.from)])).toEqual([
      [1, 'flower-pot', 'Flower Pot', 'ground', '{"kind":"starter"}'],
      [2, 'little-fence', 'Little Fence', 'ground', '{"kind":"starter"}'],
      [3, 'hay-bale', 'Hay Bale', 'ground', '{"kind":"starter"}'],
      [4, 'mushroom-stool', 'Mushroom Stool', 'ground', '{"kind":"trip","place":1}'],
      [5, 'lantern-post', 'Lantern Post', 'ground', '{"kind":"trip","place":2}'],
      [6, 'kite', 'Kite', 'back', '{"kind":"trip","place":3}'],
      [7, 'pond-rock', 'Pond Rock', 'ground', '{"kind":"trip","place":4}'],
      [8, 'birdbath', 'Birdbath', 'ground', '{"kind":"trip","place":5}'],
      [9, 'tulip-patch', 'Tulip Patch', 'ground', '{"kind":"season","season":1}'],
      [10, 'paddling-pool', 'Paddling Pool', 'ground', '{"kind":"season","season":2}'],
      [11, 'pumpkin', 'Pumpkin', 'ground', '{"kind":"season","season":3}'],
      [12, 'snowman', 'Snowman', 'ground', '{"kind":"season","season":4}'],
      [13, 'picnic-rug', 'Picnic Rug', 'ground', '{"kind":"title","title":26}'],
      [14, 'trophy-stand', 'Trophy Stand', 'ground', '{"kind":"title","title":27}'],
      [15, 'pennant-string', 'Pennant String', 'back', '{"kind":"title","title":28}'],
      [16, 'star-lamp', 'Star Lamp', 'back', '{"kind":"title","title":29}'],
      [17, 'cosy-cushion', 'Cosy Cushion', 'ground', '{"kind":"title","title":30}'],
      [18, 'toy-balls', 'Toy Ball Pile', 'ground', '{"kind":"title","title":31}'],
      [19, 'garden-bench', 'Garden Bench', 'ground', '{"kind":"title","title":32}'],
      [20, 'bunny-bush', 'Bunny-ear Bush', 'ground', '{"kind":"title","title":33}'],
    ]);
    expect(getDecor(6)).toBe(DECOR[5]);
    expect(getDecor(99)).toBeUndefined();
    expect(DECOR.filter(isStarterDecor).map((d) => d.id)).toEqual([1, 2, 3]);
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
    expect(new Set(DECOR.map((d) => d.key)).size).toBe(DECOR.length);
  });

  it('every DECOR source points at a real place, season or achievement; at most one trip piece per place and exactly one season piece per season', () => {
    for (const d of DECOR) {
      if (d.from.kind === 'trip') expect(PLACES.some((p) => p.id === (d.from as { place: number }).place), d.key).toBe(true);
      if (d.from.kind === 'season') expect(getSeason((d.from as { season: number }).season), d.key).toBeDefined();
      if (d.from.kind === 'title') expect(getAchievement((d.from as { title: number }).title), d.key).toBeDefined();
    }
    for (const p of PLACES) expect(DECOR.filter((d) => d.from.kind === 'trip' && d.from.place === p.id).length, p.key).toBeLessThanOrEqual(1);
    for (const s of SEASONS) {
      expect(DECOR.filter((d) => d.from.kind === 'season' && d.from.season === s.id), s.key).toHaveLength(1);
      expect(decorOfSeason(s.id)).toBeDefined();
    }
    expect(decorOfPlace(3)).toBe(DECOR[5]);
    expect(decorOfPlace(99)).toBeUndefined();
    expect(decorOfSeason(4)).toBe(DECOR[11]);
  });

  it('YARD_SLOTS is two back spots then eight ground spots', () => {
    expect(YARD_SLOTS).toEqual(['back', 'back', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground']);
  });

  it('appends ACHIEVEMENTS.slice(25, 33) exactly as the spec table; each decor 13-20 is the prize of exactly one title, and that title is its DECOR source', () => {
    expect(ACHIEVEMENTS.slice(25, 33).map((a) => [a.id, a.key, a.group, a.title, a.how, a.metric, a.need, a.decor ?? null])).toEqual([
      [26, 'picnic-chef', 'kitchen', 'Picnic Chef', 'Cook 25 dishes', 'tally.cook', 25, 13],
      [27, 'trophy-keeper', 'spar', 'Trophy Keeper', 'Win 2 Game nights', 'trophies', 2, 14],
      [28, 'party-planner', 'play', 'Party Planner', 'Finish 5 festivals', 'festivals', 5, 15],
      [29, 'home-sweet-coop', 'care', 'Home Sweet Coop', 'Decorate 6 spots in the yard', 'decorPlaced', 6, 16],
      [30, 'snuggle-expert', 'care', 'Snuggle Expert', 'Tuck in a sleeping pet 30 times', 'tally.tuck', 30, 17],
      [31, 'ball-champ', 'care', 'Ball Champ', 'Play ball 40 times', 'tally.ball', 40, 18],
      [32, 'best-buddies', 'care', 'Best Buddies', 'Become Best Friends with 2 pets', 'bondBest', 2, 19],
      [33, 'spar-star', 'spar', 'Spar Star', 'Win 25 spars', 'sparWins', 25, 20],
    ]);
    for (const id of [13, 14, 15, 16, 17, 18, 19, 20]) {
      const owners = ACHIEVEMENTS.filter((a) => a.decor === id);
      expect(owners, String(id)).toHaveLength(1);
      expect(getDecor(id)!.from).toEqual({ kind: 'title', title: owners[0]!.id });
    }
    expect(ACHIEVEMENTS).toHaveLength(33);
  });

  it('titles 26-33 have exactly the keys group, how, id, key, metric, need, title and decor', () => {
    for (const a of ACHIEVEMENTS.slice(25, 33)) expect(Object.keys(a).sort(), a.key).toEqual(['decor', 'group', 'how', 'id', 'key', 'metric', 'need', 'title']);
  });

  it('no title has both a hat and a decor, and achievements 1-25 have no decor', () => {
    for (const a of ACHIEVEMENTS) expect(a.hat !== undefined && a.decor !== undefined, a.key).toBe(false);
    for (const a of ACHIEVEMENTS.slice(0, 25)) expect(a.decor, a.key).toBeUndefined();
  });

  it('every tally metric in the new titles matches TALLY_KEY', () => {
    for (const a of ACHIEVEMENTS.slice(25, 33)) {
      if (a.metric.startsWith('tally.')) expect(a.metric.slice(6), a.key).toMatch(TALLY_KEY);
    }
  });

  it('no DECOR name or new title text says "recipe"; DECOR_FIND_LINE fills every placeholder', () => {
    const texts = [...DECOR.map((d) => d.name), ...ACHIEVEMENTS.slice(25).flatMap((a) => [a.title, a.how]), DECOR_FIND_LINE];
    for (const t of texts) expect(t.toLowerCase(), t).not.toContain('recipe');
    expect(DECOR_FIND_LINE).toBe('{name} found {decor} for the coop!');
    expect(fillStory(DECOR_FIND_LINE, { name: 'Pip', decor: withArticle('Kite') })).toBe('Pip found a Kite for the coop!');
    expect(withArticle('Owl')).toBe('an Owl');
  });
});

describe('keeper options', () => {
  it('keeper option tables have 4, 4, 6 and 6 rows with unique keys, and none says "recipe"', async () => {
    const { KEEPER_SKINS, KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS } = await import('./index');
    const tables = [KEEPER_SKINS, KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS];
    expect(tables.map((t) => t.length)).toEqual([4, 4, 6, 6]);
    expect(KEEPER_SKINS.map((o) => o.key)).toEqual(['light', 'warm', 'tan', 'deep']);
    expect(KEEPER_HAIRSTYLES.map((o) => o.name)).toEqual(['Short', 'Long', 'Curly', 'Tied up']);
    expect(KEEPER_HAIR_COLORS.map((o) => o.key)).toEqual(['dark', 'brown', 'ginger', 'golden', 'silver', 'lilac']);
    expect(KEEPER_SHIRTS.map((o) => o.key)).toEqual(['rose', 'teal', 'gold', 'leaf', 'lilac', 'orange']);
    for (const t of tables) {
      expect(new Set(t.map((o) => o.key)).size).toBe(t.length);
      for (const o of t) expect(`${o.key} ${o.name}`.toLowerCase()).not.toContain('recipe');
    }
  });
});
