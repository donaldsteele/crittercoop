import { describe, expect, it, test } from 'vitest';
import { parseRoute } from './router';

describe('parseRoute', () => {
  it('reads an adopt code', () => {
    expect(parseRoute('#/adopt/abc')).toEqual({ name: 'adoptCode', code: 'abc' });
  });

  it('reads the spar routes', () => {
    expect(parseRoute('#/spar/pet/x1')).toEqual({ name: 'spar', petId: 'x1' });
    expect(parseRoute('#/spar/abc')).toEqual({ name: 'sparCode', code: 'abc' });
    expect(parseRoute('#/spar/pet/')).toEqual({ name: 'home' });
    expect(parseRoute('#/spar/pet/x1/extra')).toEqual({ name: 'home' });
  });

  it('drops punctuation a tapped link picked up after the code', () => {
    expect(parseRoute('#/adopt/CODE_x-1).')).toEqual({ name: 'adoptCode', code: 'CODE_x-1' });
    expect(parseRoute('#/spar/CODE_x-1).')).toEqual({ name: 'sparCode', code: 'CODE_x-1' });
    expect(parseRoute('#/adopt/CODE"')).toEqual({ name: 'adoptCode', code: 'CODE' });
    expect(parseRoute('#/spar/CODE!')).toEqual({ name: 'sparCode', code: 'CODE' });
    expect(parseRoute('#/adopt/).')).toEqual({ name: 'home' });
  });

  it('#/decorate parses to home with the decorate intent; #/decorate/x is home', () => {
    expect(parseRoute('#/decorate')).toEqual({ name: 'home', intent: 'decorate' });
    expect(parseRoute('#/decorate/x')).toEqual({ name: 'home' });
    expect(parseRoute('#/decorate/')).toEqual({ name: 'home' });
  });

  it('#/festival is home with the festival intent; #/festival/x is home', () => {
    expect(parseRoute('#/festival')).toEqual({ name: 'home', intent: 'festival' });
    expect(parseRoute('#/festival/x')).toEqual({ name: 'home' });
  });

  it('reads the note route', () => {
    expect(parseRoute('#/note/abc')).toEqual({ name: 'note', id: 'abc' });
    expect(parseRoute('#/note/')).toEqual({ name: 'home' });
  });

  it('reads the quest route', () => {
    expect(parseRoute('#/quest/abc')).toEqual({ name: 'quest', id: 'abc' });
    expect(parseRoute('#/quest/')).toEqual({ name: 'home' });
    expect(parseRoute('#/quest/abc/extra')).toEqual({ name: 'home' });
  });

  it('reads the play route', () => {
    expect(parseRoute('#/play/abc')).toEqual({ name: 'play', id: 'abc' });
    expect(parseRoute('#/play/')).toEqual({ name: 'home' });
    expect(parseRoute('#/play/abc/extra')).toEqual({ name: 'home' });
  });

  it('reads the combine route', () => {
    expect(parseRoute('#/combine/abc')).toEqual({ name: 'combine', id: 'abc' });
    expect(parseRoute('#/combine/')).toEqual({ name: 'home' });
    expect(parseRoute('#/combine/abc/extra')).toEqual({ name: 'home' });
  });

  it('reads the journal routes', () => {
    expect(parseRoute('#/journal')).toEqual({ name: 'journal', tab: 'species' });
    expect(parseRoute('#/journal/recipes')).toEqual({ name: 'journal', tab: 'recipes' });
    expect(parseRoute('#/journal/trinkets')).toEqual({ name: 'journal', tab: 'trinkets' });
    expect(parseRoute('#/journal/family')).toEqual({ name: 'journal', tab: 'family' });
    expect(parseRoute('#/journal/family/ab12cd34')).toEqual({ name: 'journal', tab: 'family', focus: 'ab12cd34' });
  });

  it('#/journal/titles is the titles tab; #/journal/title is home', () => {
    expect(parseRoute('#/journal/titles')).toEqual({ name: 'journal', tab: 'titles' });
    expect(parseRoute('#/journal/title')).toEqual({ name: 'home' });
  });

  it('sends other journal hashes home', () => {
    expect(parseRoute('#/journal/nope')).toEqual({ name: 'home' });
    expect(parseRoute('#/journal/species')).toEqual({ name: 'home' });
    expect(parseRoute('#/journal/')).toEqual({ name: 'home' });
    expect(parseRoute('#/journal/recipes/x')).toEqual({ name: 'home' });
    expect(parseRoute('#/journal/family/')).toEqual({ name: 'home' });
    expect(parseRoute('#/journal/family/ab12cd34/extra')).toEqual({ name: 'home' });
  });

  it('reads the diary and postcard routes', () => {
    expect(parseRoute('#/pet/abc/diary')).toEqual({ name: 'diary', id: 'abc' });
    expect(parseRoute('#/pet/abc/postcard')).toEqual({ name: 'postcard', id: 'abc' });
    expect(parseRoute('#/pet/abc/postcard/3')).toEqual({ name: 'postcard', id: 'abc', entry: 3 });
    expect(parseRoute('#/pet/abc/postcard/x')).toEqual({ name: 'home' });
    expect(parseRoute('#/pet/abc/other')).toEqual({ name: 'home' });
  });

  it('reads a pet id', () => {
    expect(parseRoute('#/pet/x1')).toEqual({ name: 'pet', id: 'x1' });
  });

  it('reads the plain routes', () => {
    expect(parseRoute('#/meadow')).toEqual({ name: 'home', intent: 'meadow' });
    expect(parseRoute('#/meadow/x')).toEqual({ name: 'home' });
    expect(parseRoute('#/adopt')).toEqual({ name: 'adopt' });
    expect(parseRoute('#/settings')).toEqual({ name: 'settings' });
    expect(parseRoute('#/share/x1')).toEqual({ name: 'share', id: 'x1' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
  });

  it('reads the dev gallery in dev builds', () => {
    expect(parseRoute('#/dev/sprites')).toEqual({ name: 'devSprites' });
  });

  it('sends unknown or malformed hashes home', () => {
    expect(parseRoute('#/nope')).toEqual({ name: 'home' });
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/pet/')).toEqual({ name: 'home' });
    expect(parseRoute('#/pet/x1/extra')).toEqual({ name: 'home' });
  });
});

describe('Kitchen routes', () => {
  it('reads the kitchen, gather game and cook routes', () => {
    expect(parseRoute('#/kitchen')).toEqual({ name: 'home', intent: 'kitchen' });
    expect(parseRoute('#/kitchen/pond')).toEqual({ name: 'kitchenGame', game: 'pond' });
    expect(parseRoute('#/kitchen/berry-patch')).toEqual({ name: 'kitchenGame', game: 'berry-patch' });
    expect(parseRoute('#/kitchen/cook/3')).toEqual({ name: 'cook', dishId: 3 });
  });

  it('treats anything else under kitchen as home', () => {
    expect(parseRoute('#/kitchen/stir')).toEqual({ name: 'home' });
    expect(parseRoute('#/kitchen/cook/x')).toEqual({ name: 'home' });
    expect(parseRoute('#/kitchen/cook')).toEqual({ name: 'home' });
    expect(parseRoute('#/kitchen/cook/3/4')).toEqual({ name: 'home' });
    expect(parseRoute('#/kitchen/')).toEqual({ name: 'home' });
  });
});

describe('Game night routes', () => {
  it('reads the Game night routes', () => {
    expect(parseRoute('#/gamenight')).toEqual({ name: 'gameNight' });
    expect(parseRoute('#/gamenight/join')).toEqual({ name: 'gameNightJoin' });
    expect(parseRoute('#/gamenight/host')).toEqual({ name: 'gameNightHost' });
    expect(parseRoute('#/gamenight/trophy')).toEqual({ name: 'gameNightTrophy' });
    expect(parseRoute('#/gamenight/play/match')).toEqual({ name: 'duoGame', game: 'match' });
    expect(parseRoute('#/gamenight/play/copy')).toEqual({ name: 'duoGame', game: 'copy' });
    expect(parseRoute('#/gamenight/play/bop')).toEqual({ name: 'duoGame', game: 'bop' });
    expect(parseRoute('#/gamenight/play/hop')).toEqual({ name: 'home' });
    expect(parseRoute('#/gamenight/play')).toEqual({ name: 'home' });
    expect(parseRoute('#/gamenight/other')).toEqual({ name: 'home' });
    expect(parseRoute('#/gamenight/')).toEqual({ name: 'home' });
  });

  it('reads the join and trophy links', () => {
    expect(parseRoute('#/join/CODE_x-1')).toEqual({ name: 'joinCode', code: 'CODE_x-1' });
    expect(parseRoute('#/trophy/CODE_x-1).')).toEqual({ name: 'trophyCode', code: 'CODE_x-1' });
    expect(parseRoute('#/join/')).toEqual({ name: 'home' });
    expect(parseRoute('#/trophy/!')).toEqual({ name: 'home' });
  });

  it('reads the gift and team routes and strips trailing punctuation from a code', () => {
    expect(parseRoute('#/gift')).toEqual({ name: 'gift' });
    expect(parseRoute('#/gift/thanks/abc')).toEqual({ name: 'giftThanks', reportId: 'abc' });
    expect(parseRoute('#/gift/thanks/')).toEqual({ name: 'home' });
    expect(parseRoute('#/gift/CODE_x-1')).toEqual({ name: 'giftCode', code: 'CODE_x-1' });
    expect(parseRoute('#/team/CODE_x-1')).toEqual({ name: 'teamCode', code: 'CODE_x-1' });
    expect(parseRoute('#/gift/CODE_x-1).')).toEqual({ name: 'giftCode', code: 'CODE_x-1' });
    expect(parseRoute('#/team/CODE).')).toEqual({ name: 'teamCode', code: 'CODE' });
    expect(parseRoute('#/team')).toEqual({ name: 'home' });
    expect(parseRoute('#/gift/).')).toEqual({ name: 'home' });
  });
});

test('#/backpack parses to backpack; #/backpack/x is home', () => {
  expect(parseRoute('#/backpack')).toEqual({ name: 'backpack' });
  expect(parseRoute('#/backpack/x')).toEqual({ name: 'home' });
  expect(parseRoute('#/backpack/')).toEqual({ name: 'home' });
});
