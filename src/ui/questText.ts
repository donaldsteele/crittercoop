import type { ExploreRefusal } from '../core/expeditionOps';
import { hash32 } from '../core/hash';
import { createRng } from '../core/rng';
import type { Choice, Loot } from '../core/types';
import { FOODS, TRINKETS, getDish, getPlace } from '../data';
import type { StatKey } from '../data';
import { tiredHint } from './kitchenText';

// Copy for expeditions: refusals, trip lengths and loot.

/** Why a pet can't set off on a trip. Op errors outside ExploreRefusal (such as 'unknown-content') get a gentle line. */
export function exploreRefusalText(name: string, reason: ExploreRefusal | string): string {
  if (reason === 'asleep') return `${name} is asleep`;
  if (reason === 'tired') return tiredHint(name);
  if (reason === 'in-meadow') return `${name} is resting in the Meadow`;
  if (reason === 'away') return `${name} is away exploring`;
  if (reason === 'ran-away') return `${name} ran away`;
  if (reason === 'no-pet') return "That pet isn't here.";
  return `${name} can't set off right now. Try again later.`;
}

/** A trip length: '15 min', '1 h 30 min', '3 h'. */
export function durationText(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Food names that read the same for one or many. */
const SAME_PLURAL = new Set(['sunfish', 'sea-kelp', 'starfruit']);

function foodCount(foodId: number, n: number): string {
  const food = FOODS.find((f) => f.id === foodId);
  if (!food) return `${n} ${n === 1 ? 'snack' : 'snacks'}`;
  if (n === 1 || SAME_PLURAL.has(food.key)) return `${n} ${food.name}`;
  return `${n} ${/[^aeiou]y$/.test(food.name) ? `${food.name.slice(0, -1)}ies` : `${food.name}s`}`;
}

const withArticle = (name: string): string => `${/^[AEIOU]/i.test(name) ? 'an' : 'a'} ${name}`;

/** What a trip brought home: '2 Glowberries, 1 Mushroom, an egg and a Snail Shell'; nothing → 'nothing this time'. */
export function lootText(loot: Loot): string {
  const parts = Object.entries(loot.foods)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => foodCount(Number(id), n));
  if (loot.eggSpeciesId !== undefined) parts.push('an egg');
  if (loot.trinketId !== undefined) {
    const trinket = TRINKETS.find((t) => t.id === loot.trinketId);
    parts.push(trinket ? withArticle(trinket.name) : 'a keepsake');
  }
  if (parts.length === 0) return 'nothing this time';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function placeName(id: number): string {
  return getPlace(id)?.name ?? 'somewhere';
}

/** The button label for each stat choice at an encounter. */
export const CHOICE_LABELS: Record<StatKey, string> = {
  speed: 'Dash for it', brawn: 'Put your back into it', wits: 'Think it through', charm: 'Cheer them on',
};

export const comfortLabel = (name: string): string => `Comfort ${name}`;

/** '{name} decides in 4 min…' for the time left on an open encounter, rounded up; under a minute reads gently. */
export function decidesInText(name: string, ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  return ms < 60_000 ? `${name} decides in less than a minute…` : `${name} decides in ${minutes} min…`;
}

export type ChoiceSlot = 'stat0' | 'stat1' | 'treat';

/**
 * The order the two stat buttons and Toss a treat appear in at encounter `index` of a trip: shuffled from the trip
 * seed so the right answer isn't always first, and the same every time it is drawn. Display only, never stored.
 */
export function choiceOrder(seed: number, index: number): ChoiceSlot[] {
  const rng = createRng(hash32('choices', seed, index));
  const slots: ChoiceSlot[] = ['stat0', 'stat1', 'treat'];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
  }
  return slots;
}

/** 'You chose: Dash for it', for a decided encounter on a report; none for an encounter left to decide itself. */
export function chosenText(choice: Choice | undefined, name: string): string | undefined {
  if (!choice) return undefined;
  if (choice.kind === 'stat') return `You chose: ${CHOICE_LABELS[choice.stat]}`;
  if (choice.kind === 'treat') return `You chose: Toss ${getDish(choice.dishId)?.name ?? 'a treat'}`;
  return `You chose: ${comfortLabel(name)}`;
}
