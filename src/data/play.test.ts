import { describe, expect, it } from 'vitest';
import { EXTRA_GAMES, GAMES, GAME_INFO, PLAY_GAMES, GAME_TUNING, PLAY_TRAIT_EFFECTS, SNACK_FACES, TRAITS, gameKeyOf } from '.';
import type { GameKey } from '.';

describe('play data', () => {
  it('PLAY_GAMES is the frozen rows plus the extras, with unique ids and keys', () => {
    expect(PLAY_GAMES.slice(0, 3)).toEqual(GAMES);
    expect(PLAY_GAMES).toEqual([...GAMES, ...EXTRA_GAMES]);
    expect(new Set(PLAY_GAMES.map((g) => g.id)).size).toBe(PLAY_GAMES.length);
    expect(new Set(PLAY_GAMES.map((g) => g.key)).size).toBe(PLAY_GAMES.length);
    for (const g of EXTRA_GAMES) expect(g.id).toBeGreaterThanOrEqual(4);
  });

  it('every PLAY_GAMES key has info and tuning', () => {
    for (const g of PLAY_GAMES) {
      const key = g.key as GameKey;
      expect(GAME_INFO[key]?.id).toBe(g.id);
      expect(GAME_TUNING[key]).toBeTruthy();
    }
  });

  it('GAME_INFO matches the frozen GAMES rows', () => {
    for (const key of Object.keys(GAME_INFO) as GameKey[]) {
      const info = GAME_INFO[key];
      expect(PLAY_GAMES.find((g) => g.id === info.id)?.key).toBe(key);
      expect(gameKeyOf(info.id)).toBe(key);
    }
    expect(GAME_INFO['snack-catch'].stat).toBe('speed');
    expect(GAME_INFO.hop.stat).toBe('brawn');
    expect(GAME_INFO.match.stat).toBe('wits');
    expect(GAME_INFO.dance.stat).toBe('charm');
    expect(gameKeyOf(9)).toBeUndefined();
  });

  it('GAMES and the content-ids fixture are unchanged', () => {
    expect(GAMES).toEqual([
      { id: 1, key: 'snack-catch', name: 'Snack Catch' },
      { id: 2, key: 'hop', name: 'Hop' },
      { id: 3, key: 'match', name: 'Match' },
    ]);
  });

  it('EXTRA_GAMES are exactly the five new games, in order', () => {
    expect(EXTRA_GAMES).toEqual([
      { id: 4, key: 'dance', name: 'Dance Off' },
      { id: 5, key: 'visitors', name: 'Visitors' },
      { id: 6, key: 'copy', name: 'Copy Me' },
      { id: 7, key: 'bop', name: 'Burrow Bop' },
      { id: 8, key: 'stack', name: 'Rock Stack' },
    ]);
  });

  it('aloof and clingy have play effects', () => {
    expect(PLAY_TRAIT_EFFECTS.aloof).toEqual({ giveUpChance: 0.2, funBonus: -5 });
    expect(PLAY_TRAIT_EFFECTS.clingy).toEqual({ funBonus: 10 });
  });

  it('every PLAY_TRAIT_EFFECTS key is a trait key', () => {
    const keys = new Set(TRAITS.map((t) => t.key));
    for (const k of Object.keys(PLAY_TRAIT_EFFECTS)) expect(keys.has(k)).toBe(true);
  });

  it('every game has tuning with tier1 < tier2', () => {
    for (const key of Object.keys(GAME_INFO) as GameKey[]) {
      const t = GAME_TUNING[key];
      expect(t.durationMs).toBeGreaterThan(0);
      expect(t.tiers[0]).toBeLessThan(t.tiers[1]);
    }
  });

  it('SNACK_FACES has 6 names', () => {
    expect(SNACK_FACES).toHaveLength(6);
  });
});
