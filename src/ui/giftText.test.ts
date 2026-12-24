import { describe, expect, it } from 'vitest';
import { DISHES, FOODS, TRINKETS } from '../data';
import { giftOrTeamNotice, giftWhat, itemName, takeGiftError } from './giftText';

const food = (name: string) => FOODS.find((f) => f.name === name)!.id;

describe('giftText', () => {
  it('giftWhat: "2 Glowberries", "a Moon Pebble", "1 Berry Tart"', () => {
    expect(giftWhat({ item: 'food', itemId: food('Glowberry'), count: 2 })).toBe('2 Glowberries');
    const pebble = TRINKETS.find((t) => t.name === 'Moon Pebble');
    if (pebble) expect(giftWhat({ item: 'trinket', itemId: pebble.id, count: 1 })).toBe('a Moon Pebble');
    expect(giftWhat({ item: 'trinket', itemId: TRINKETS[0]!.id, count: 1 })).toMatch(/^an? /);
    expect(giftWhat({ item: 'dish', itemId: 1, count: 1 })).toBe('1 Berry Tart');
    expect(giftWhat({ item: 'dish', itemId: 1, count: 3 })).toBe('3 Berry Tarts');
  });

  it('giftWhat adds es after s, sh, ch, x and z', () => {
    const glass = TRINKETS.find((t) => t.name === 'Sea Glass')!;
    expect(giftWhat({ item: 'trinket', itemId: glass.id, count: 2 })).toBe('2 Sea Glasses');
  });

  it('giftWhat never says recipe for any dish, food or trinket', () => {
    for (const d of DISHES) expect(giftWhat({ item: 'dish', itemId: d.id, count: 2 })).not.toMatch(/recipe/i);
    for (const f of FOODS) expect(giftWhat({ item: 'food', itemId: f.id, count: 2 })).not.toMatch(/recipe/i);
    for (const t of TRINKETS) expect(giftWhat({ item: 'trinket', itemId: t.id, count: 2 })).not.toMatch(/recipe/i);
  });

  it('itemName falls back for an unknown id', () => {
    expect(itemName('food', 9999)).toBe('something');
  });

  it('notices and errors use the exact copy', () => {
    expect(giftOrTeamNotice('gift', 'abc')).toEqual({ text: "That's a gift code.", button: 'Open gift', hash: '#/gift/abc' });
    expect(giftOrTeamNotice('team', 'abc')).toEqual({ text: "That's a team trip code.", button: 'Open team trip', hash: '#/team/abc' });
    expect(takeGiftError('own-gift')).toBe("That's your own gift!");
    expect(takeGiftError('already-taken')).toBe("You've already taken this gift.");
  });

  it('giftWhat: "a Kite", "2 Snowmen", "3 Tulip Patches"', () => {
    expect(giftWhat({ item: 'decor', itemId: 6, count: 1 })).toBe('a Kite');
    expect(giftWhat({ item: 'decor', itemId: 12, count: 2 })).toBe('2 Snowmen');
    expect(giftWhat({ item: 'decor', itemId: 9, count: 3 })).toBe('3 Tulip Patches');
    expect(giftWhat({ item: 'decor', itemId: 4, count: 2 })).toBe('2 Mushroom Stools');
    expect(itemName('decor', 12)).toBe('Snowman');
  });
});
