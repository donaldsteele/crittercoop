import type { SfxName } from '../audio/sfx';
import type { Reaction } from '../core/care';

/** The sound for each care reaction, shared by the pet page and the game picker. */
export const REACTION_SOUNDS: Record<Reaction, SfxName> = {
  yum: 'feed', love: 'love', yuck: 'yuck', full: 'error', happy: 'play', sleepy: 'sleep', awake: 'tap', 'too-tired': 'error',
  perky: 'feed', 'not-tired': 'error',
};
