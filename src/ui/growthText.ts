import { isGrownUp } from '../core/growth';
import type { Pet } from '../core/types';
import { DRIFT_TRAITS } from '../data';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function stageName(pet: Pet): 'Baby' | 'Adult' {
  return isGrownUp(pet) ? 'Adult' : 'Baby';
}

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** The pet-page hint for a baby's Coop time left: whole days from a day on, whole hours (at least 1) below it. */
export function growsUpText(ms: number): string {
  const left = ms >= DAY_MS ? plural(Math.ceil(ms / DAY_MS), 'day') : plural(Math.max(1, Math.ceil(ms / HOUR_MS)), 'hour');
  return `Grows up in about ${left}.`;
}

/** The toast for a pet whose care drifted a trait to `to` (a drift trait id). */
export function driftText(name: string, to: number): string {
  return to === DRIFT_TRAITS.clingy.id ? `${name} has grown clingy.` : `${name} seems a little aloof lately.`;
}

const DRIFT_IDS: ReadonlySet<number> = new Set(Object.values(DRIFT_TRAITS).map((d) => d.id));

/** True for the traits only care can give (aloof and clingy). */
export function isDriftTrait(id: number): boolean {
  return DRIFT_IDS.has(id);
}
