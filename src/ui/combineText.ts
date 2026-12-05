import type { CombineRefusal, CombineResult } from '../core/combine';
import { refusalText } from './sparText';
import { tiredHint } from './kitchenText';

// Copy for combining two adults into an egg.

const HOUR = 3_600_000;

/** How long until a pet may combine again, in whole hours rounded up (at least 1). */
export function cooldownText(ms: number): string {
  const hours = Math.max(1, Math.ceil(ms / HOUR));
  return `Ready again in about ${hours} ${hours === 1 ? 'hour' : 'hours'}.`;
}

/** Why a pet can't combine. `leftMs` is the cooldown left, for 'cooldown'. */
export function combineRefusalText(name: string, reason: CombineRefusal | string, leftMs = 0): string {
  switch (reason) {
    case 'baby':
      return `${name} is still a Baby`;
    case 'cooldown':
      return `${name} needs a rest. ${cooldownText(leftMs)}`;
    case 'tired':
      return tiredHint(name);
    case 'asleep':
    case 'in-meadow':
    case 'away':
    case 'ran-away':
    case 'no-pet':
      return refusalText(name, reason);
    case 'basket-full':
      return 'The egg basket is full';
    case 'same-pet':
      return 'Pick a different pet';
    default:
      return "Couldn't combine right now. Try again.";
  }
}

export function recipeCountText(found: number, total: number): string {
  return `Secret recipes found: ${found} of ${total}`;
}

/** The result card: who made the egg, then whether it was a secret recipe and where the egg went. */
export function combineResultText(a: string, b: string, r: CombineResult): { title: string; lines: string[] } {
  const lines: string[] = [];
  if (r.recipeId !== undefined) {
    lines.push(r.firstFind ? 'Secret recipe found! Something new is inside.' : "A secret recipe! You've found this one before.");
  }
  lines.push(r.placed === 'incubator' ? "It's warming in the incubator." : "It's waiting in the basket.");
  return { title: `${a} and ${b} made an egg!`, lines };
}

/** The hatch toast for a hybrid: "brand-new" only for the first of its species the coop has known. */
export function hybridHatchText(name: string, speciesName: string, first: boolean): string {
  return first ? `${name} hatched! It's a brand-new ${speciesName}.` : `${name} hatched! It's a${/^[AEIOU]/.test(speciesName) ? 'n' : ''} ${speciesName}!`;
}
