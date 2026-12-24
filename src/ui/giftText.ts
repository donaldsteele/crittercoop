import { DECOR, DISHES, FOODS, TRINKETS } from '../data';
import type { GiftItem } from '../core/giftOps';
import type { GiftItemType } from '../core/sharecode';

// Copy for gifts and team trips. A dish is a "dish" or a "treat", never a "recipe".

const DEFS = { food: FOODS, dish: DISHES, trinket: TRINKETS, decor: DECOR } as const;

/** The name of a gift item; a made-up id reads as "something". */
export function itemName(item: GiftItemType, id: number): string {
  return (DEFS[item] as readonly { id: number; name: string }[]).find((d) => d.id === id)?.name ?? 'something';
}

const plural = (name: string): string =>
  /man$/.test(name) ? `${name.slice(0, -3)}men` : /[^aeiou]y$/i.test(name) ? `${name.slice(0, -1)}ies` : /(s|sh|ch|x|z)$/i.test(name) ? `${name}es` : `${name}s`;

/** What a gift holds, in words: "2 Glowberries", "a Moon Pebble", "3 Berry Tarts", "a Kite", "2 Snowmen". */
export function giftWhat(g: GiftItem): string {
  const name = itemName(g.item, g.itemId);
  if ((g.item === 'trinket' || g.item === 'decor') && g.count === 1) return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
  return `${g.count} ${g.count === 1 ? name : plural(name)}`;
}

/** A gift or team trip code opened on a screen that can't use it: say so, and where to open it. */
export function giftOrTeamNotice(kind: 'gift' | 'team', code: string): { text: string; button: string; hash: string } {
  return kind === 'gift'
    ? { text: "That's a gift code.", button: 'Open gift', hash: `#/gift/${code}` }
    : { text: "That's a team trip code.", button: 'Open team trip', hash: `#/team/${code}` };
}

export const OWN_GIFT = "That's your own gift!";
export const TAKEN_GIFT = "You've already taken this gift.";
export const NEWER_GIFT = 'This gift needs a newer Critter Coop.';
export const BROKEN_GIFT = 'This code looks broken. Ask your friend to send it again.';
export const NOT_GIFT = "That's not a gift code.";

/** Why a gift could not be taken. */
export function takeGiftError(e: string): string {
  if (e === 'own-gift') return OWN_GIFT;
  if (e === 'already-taken') return TAKEN_GIFT;
  return "Couldn't take the gift right now. Try again.";
}
