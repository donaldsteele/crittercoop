export type FrameKey = 'idle0' | 'idle1' | 'eat' | 'sleep' | 'happy' | 'sad'; // a pet's poses, in order
export type EggFrameKey = 'egg0' | 'egg1' | 'crack'; // an egg's frames, in order
export const FRAME_ORDER: readonly FrameKey[] = ['idle0', 'idle1', 'eat', 'sleep', 'happy', 'sad'];
export const EGG_FRAME_ORDER: readonly EggFrameKey[] = ['egg0', 'egg1', 'crack'];

/** A baby's box in layout px. */
export const BABY_SIZE = 16;
/** An adult's box in layout px. */
export const ADULT_SIZE = 24;
/** An egg's box in layout px. */
export const EGG_SIZE = 16;
