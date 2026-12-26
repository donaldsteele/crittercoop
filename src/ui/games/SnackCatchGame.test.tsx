import { describe, expect, it } from 'vitest';
import { SNACK_RULES } from '../../data';
import { SWAY } from '../../render/habits';
import { ADULT_SIZE, BABY_SIZE } from '../../render/sprites';
import { STILL_REACH } from '../layout';
import { snackPetLeft } from './SnackCatchGame';

describe('snackPetLeft', () => {
  it('keeps the pet\'s art (its box, with STILL_REACH and a sway round it) on the field at either end, and the pet under petX between', () => {
    for (const size of [BABY_SIZE, ADULT_SIZE]) {
      for (let petX = SNACK_RULES.minX; petX <= SNACK_RULES.maxX; petX += 0.25) {
        const x = snackPetLeft(petX, size);
        expect(x - STILL_REACH - SWAY, `${size} at ${petX}`).toBeGreaterThanOrEqual(0);
        expect(x + size + STILL_REACH + SWAY, `${size} at ${petX}`).toBeLessThanOrEqual(SNACK_RULES.fieldW);
      }
      // away from the ends the pet stands centred on petX, as before
      expect(snackPetLeft(SNACK_RULES.fieldW / 2, size)).toBe(Math.round(SNACK_RULES.fieldW / 2 - size / 2));
      expect(snackPetLeft(40.4, size)).toBe(Math.round(40.4 - size / 2));
    }
  });
});
