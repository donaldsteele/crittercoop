import type { Pet } from '../../core/types';
import { friendCoop } from '../screens/gameNightTestKit';

/** Two different pets for the two-player view tests, named Mochi (player 1) and Biscuit (player 2). */
export function duoPets(): [Pet, Pet] {
  const a = Object.values(friendCoop(31).pets)[0]!.pet;
  const b = Object.values(friendCoop(32).pets)[0]!.pet;
  return [{ ...a, name: 'Mochi' }, { ...b, name: 'Biscuit' }];
}
