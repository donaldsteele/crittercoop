import type { BondStep } from '../core/types';

/** The steps from lowest to highest. */
export const BOND_STEP_ORDER: readonly BondStep[] = ['friendly', 'close', 'trusted', 'best'];

export const BOND_STEP_NAMES: Record<BondStep, string> = { friendly: 'Friendly', close: 'Close', trusted: 'Trusted', best: 'Best Friends' };

/** The toast for a pet reaching a new Bond step. */
export const bondStepUpText = (name: string, step: BondStep): string => `${name} and you are now ${BOND_STEP_NAMES[step]}!`;
