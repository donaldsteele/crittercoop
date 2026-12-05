import { FOODS } from '../data';

// Copy for the Kitchen: what was gathered or cooked, what a dish still needs, and the tired-pet pointer.

const foodName = (id: number): string => FOODS.find((f) => f.id === id)?.name ?? 'something';

const counts = (items: Record<number, number>): [number, string][] =>
  Object.entries(items)
    .filter(([, n]) => n > 0)
    .map(([id, n]): [number, string] => [n, foodName(Number(id))]);

/** What a gathering round brought home: 'You gathered 2 Glowberry and 1 Honeycomb.' */
export function foundText(found: Record<number, number>): string {
  const parts = counts(found).map(([n, name]) => `${n} ${name}`);
  if (parts.length === 0) return 'You gathered nothing.';
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `You gathered ${list}.`;
}

/** 'Berry Tart ×2 is ready!' */
export const cookedText = (name: string, made: number): string => `${name} ×${made} is ready!`;

/** What a dish still needs: 'Need 2 Sunfish, 1 Sea Kelp'. */
export const missingText = (missing: Record<number, number>): string =>
  `Need ${counts(missing).map(([n, name]) => `${n} ${name}`).join(', ')}`;

/** The pointer a tired pet's refusal carries; the refusal is rendered with a link to the Kitchen beside it. */
export const TIRED_ASK = 'Cook a treat in the Kitchen?';
export const tiredHint = (name: string): string => `${name} is too tired. ${TIRED_ASK}`;

/** True for a refusal built by tiredHint, which gets the Kitchen link. */
export const isTiredHint = (text: string | null | undefined): boolean => !!text && text.endsWith(TIRED_ASK);

/** Why a finished Kitchen round was not applied. */
export function kitchenErrorText(error: string): string {
  if (error === 'outdated') return 'Critter Coop was updated in another tab. Reload to keep playing.';
  if (error === 'missing') return 'The ingredients are gone, so nothing was cooked.';
  return 'Something went wrong. Nothing was changed.';
}
