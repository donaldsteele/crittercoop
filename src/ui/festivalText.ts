import type { FestivalDone } from '../core/festival';
import { getDish } from '../data';

// Copy for the weekly festival: the Coop card, the Festival screen and the toast.

export const SEE_FESTIVAL = 'See the festival';
export const THIS_WEEKS = "This week's festival";

/** "This week: Kitchen Fair · 1/3", or "· Done!" once finished. */
export const cardText = (name: string, done: number, finished: boolean): string =>
  `This week: ${name} · ${finished ? 'Done!' : `${done}/3`}`;

export function endsText(daysLeft: number): string {
  if (daysLeft <= 0) return 'Ends tonight';
  if (daysLeft === 1) return 'Ends tomorrow';
  return `Ends in ${daysLeft} days`;
}

export const stepText = (n: number, need: number): string => (n >= need ? 'Done' : `${n} / ${need}`);

export const prizeText = (hat: string, owned: boolean): string =>
  owned ? `You have the ${hat}. This time the prize is a cooked treat.` : `Prize: the ${hat}`;

export const finishedText = (name: string): string => `You finished the ${name}!`;
export const nextText = (name: string): string => `Next week: ${name}`;
export const countText = (n: number): string => `Festivals finished: ${n}`;

/** "You finished the {name}! You got the {hat}!", or "... You got a {dish}." when the hat was already owned. */
export function festivalToastText(d: FestivalDone): string {
  const done = finishedText(d.def.name);
  if (d.hat) return `${done} You got the ${d.hat.name}!`;
  return `${done} You got a ${getDish(d.dishId ?? -1)?.name ?? 'treat'}.`;
}
