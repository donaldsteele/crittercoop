import { bondStep } from '../core/bond';
import type { TrickKey } from '../core/bond';
import type { BondStep } from '../core/types';

/** The steps from lowest to highest. */
export const BOND_STEP_ORDER: readonly BondStep[] = ['friendly', 'close', 'trusted', 'best'];

export const BOND_STEP_NAMES: Record<BondStep, string> = { friendly: 'Friendly', close: 'Close', trusted: 'Trusted', best: 'Best Friends' };

/** What the toast adds for a step, after the first sentence. Friendly unlocks nothing. */
const STEP_UP_EXTRA: Partial<Record<BondStep, (name: string) => string>> = {
  close: (n) => `${n} learned a trick.`,
  trusted: (n) => `${n} trains 2 more points a day.`,
  best: (n) => `${n} will bring you gifts.`,
};

/** The toast for a pet reaching a new Bond step. */
export const bondStepUpText = (name: string, step: BondStep): string => {
  const extra = STEP_UP_EXTRA[step];
  return `${name} and you are now ${BOND_STEP_NAMES[step]}!${extra ? ` ${extra(name)}` : ''}`;
};

/** The line that says a trick played, the only feedback when motion is reduced. */
export const trickLine = (name: string, trick: TrickKey): string => `${name} does a ${trick}!`;

const UNLOCK_AT: Partial<Record<BondStep, string>> = { close: 'At Close:', trusted: 'At Trusted:', best: 'At Best:' };

/** The visible prefix of an unlock: "Unlocked:" once reached, else "At Close:", "At Trusted:", "At Best:". */
export const unlockLabel = (step: BondStep, value: number): string =>
  BOND_STEP_ORDER.indexOf(bondStep(value)) >= BOND_STEP_ORDER.indexOf(step) ? 'Unlocked:' : (UNLOCK_AT[step] ?? '');

export const giftFoundText = (name: string): string => `${name} found you a gift!`;
export const GIFT_FAILED_TEXT = "That didn't work. Try again.";
