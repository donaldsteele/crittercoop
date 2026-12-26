// Old art data (dev only, never shipped): where an old pixel hat sat on each species' old pixel art. Retired from the
// game in soft art phase 2 (each soft species has its own anchors); kept for the dev gallery's old-beside-new view
// (src/ui/dev/oldArt.ts), with the old grids beside it in art/old/. Never in a save.
//
// Where a hat sits on each species, per stage, in that stage's frame art px (baby 32, adult 48), tuned by eye. Per spot:
// - `x` is the column boundary the hat centres on: for a head spanning columns L..R, x = (L + R + 1) / 2, rounded.
// - `y` is the row the hat's bottom row covers.
// `idle` is used for idle0 and idle1; a frame without its own point uses `idle`.
// Head points sit on the top of the head proper (under spikes, crests and sprouts), above the eyes. Neck points put a
// neck item a few rows under the mouth or beak, so it never reads as a mouth; in other frames they follow the head.

export type AnchorFrame = 'idle' | 'eat' | 'sleep' | 'happy' | 'sad';
export type Point = readonly [number, number];
export type FrameAnchors = { idle: Point } & Partial<Record<Exclude<AnchorFrame, 'idle'>, Point>>;
export interface StageAnchors { head: FrameAnchors; neck: FrameAnchors }

export const HAT_ANCHORS: Readonly<Record<string, { baby: StageAnchors; adult: StageAnchors }>> = {
  'fox': {
    baby: { head: { idle: [14, 6], sleep: [14, 8], sad: [14, 7] }, neck: { idle: [14, 23], sleep: [14, 25], sad: [14, 24] } },
    adult: { head: { idle: [19, 8], sleep: [19, 10], sad: [19, 9] }, neck: { idle: [19, 37], sleep: [19, 39], happy: [19, 36], sad: [19, 38] } },
  },
  'owl': {
    baby: { head: { idle: [16, 5], sleep: [16, 6] }, neck: { idle: [16, 20], sleep: [16, 22], happy: [16, 19], sad: [16, 21] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 29], sleep: [24, 31], happy: [24, 28], sad: [24, 30] } },
  },
  'axolotl': {
    baby: { head: { idle: [16, 5], sleep: [16, 6], sad: [16, 6] }, neck: { idle: [16, 23], sleep: [16, 25], happy: [16, 22], sad: [16, 25] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 31], sleep: [24, 33], happy: [24, 29], sad: [24, 33] } },
  },
  'dragon': {
    baby: { head: { idle: [16, 7], sleep: [16, 10], sad: [16, 9] }, neck: { idle: [16, 26], sleep: [16, 29], sad: [16, 28] } },
    adult: { head: { idle: [24, 9], sleep: [24, 12], sad: [24, 11] }, neck: { idle: [24, 36], sleep: [24, 39], sad: [24, 38] } },
  },
  'slime': {
    baby: { head: { idle: [16, 5], sleep: [16, 9], sad: [16, 8] }, neck: { idle: [16, 28], sleep: [16, 31], happy: [16, 25], sad: [16, 31] } },
    adult: { head: { idle: [24, 11], sleep: [24, 15], happy: [24, 9], sad: [24, 14] }, neck: { idle: [24, 47], happy: [24, 45] } },
  },
  'mossling': {
    baby: { head: { idle: [16, 7], sleep: [16, 9], sad: [17, 8] }, neck: { idle: [16, 28], sad: [17, 28] } },
    adult: { head: { idle: [24, 24], sleep: [24, 26], happy: [24, 22], sad: [24, 27] }, neck: { idle: [24, 42], happy: [24, 40] } },
  },
  'red-panda': {
    baby: { head: { idle: [14, 5], sad: [15, 5] }, neck: { idle: [14, 24], sleep: [14, 26], happy: [14, 23], sad: [15, 25] } },
    adult: { head: { idle: [19, 8] }, neck: { idle: [19, 38], sleep: [19, 40], happy: [19, 37], sad: [19, 39] } },
  },
  'hedgehog': {
    baby: { head: { idle: [16, 5], sleep: [16, 7], sad: [17, 6] }, neck: { idle: [16, 25], sleep: [16, 27], happy: [16, 24], sad: [17, 26] } },
    adult: { head: { idle: [24, 8], sleep: [24, 10], sad: [24, 9] }, neck: { idle: [24, 39], sleep: [24, 41], happy: [24, 38], sad: [24, 40] } },
  },
  'penguin': {
    baby: { head: { idle: [16, 5] }, neck: { idle: [16, 22], sleep: [16, 24], happy: [16, 21] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 29], sleep: [24, 31], happy: [24, 28] } },
  },
  'phoenix': {
    baby: { head: { idle: [16, 7], sleep: [16, 9] }, neck: { idle: [16, 24], sleep: [16, 26] } },
    adult: { head: { idle: [24, 10], sleep: [24, 12], happy: [24, 9] }, neck: { idle: [24, 32], sleep: [24, 34], happy: [24, 31] } },
  },
  'jackalope': {
    baby: { head: { idle: [16, 5] }, neck: { idle: [16, 24], sleep: [16, 26], sad: [16, 25] } },
    adult: { head: { idle: [24, 16], sleep: [24, 18], sad: [24, 17] }, neck: { idle: [24, 43], sleep: [24, 45], sad: [24, 44] } },
  },
  'griffin': {
    baby: { head: { idle: [16, 6], sleep: [16, 7], happy: [16, 5], sad: [16, 7] }, neck: { idle: [16, 26], sleep: [16, 27], happy: [16, 25], sad: [16, 27] } },
    adult: { head: { idle: [24, 8], sleep: [24, 9] }, neck: { idle: [24, 34], sleep: [24, 36], happy: [24, 33], sad: [24, 35] } },
  },
  'emberfox': {
    baby: { head: { idle: [12, 6], sleep: [12, 8], sad: [12, 7] }, neck: { idle: [12, 23], sleep: [12, 25], sad: [12, 24] } },
    adult: { head: { idle: [19, 8], sleep: [19, 10], sad: [19, 9] }, neck: { idle: [19, 37], sleep: [19, 40], happy: [19, 36], sad: [19, 39] } },
  },
  'wyrmlotl': {
    baby: { head: { idle: [16, 5], sleep: [16, 6], sad: [16, 6] }, neck: { idle: [16, 23], sleep: [16, 25], happy: [16, 22], sad: [16, 25] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 31], sleep: [24, 33], happy: [24, 29], sad: [24, 33] } },
  },
  'thistlehog': {
    baby: { head: { idle: [16, 5], sad: [17, 5] }, neck: { idle: [16, 25], sleep: [16, 27], happy: [16, 24], sad: [17, 26] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 40], sleep: [24, 42], happy: [24, 39], sad: [24, 41] } },
  },
  'hootalope': {
    baby: { head: { idle: [16, 11], sleep: [16, 12], happy: [16, 10] }, neck: { idle: [16, 28], sleep: [16, 29], happy: [16, 27] } },
    adult: { head: { idle: [24, 16], sleep: [24, 18], happy: [24, 15], sad: [24, 17] }, neck: { idle: [24, 41], sleep: [24, 43], happy: [24, 40], sad: [24, 42] } },
  },
  'puddleguin': {
    baby: { head: { idle: [16, 5] }, neck: { idle: [16, 22], sleep: [16, 24], happy: [16, 21] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 29], sleep: [24, 31], happy: [24, 28] } },
  },
  'rustgriff': {
    baby: { head: { idle: [16, 5], sleep: [16, 7] }, neck: { idle: [16, 23], sleep: [16, 26], happy: [16, 22], sad: [16, 24] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 35], sleep: [24, 37], happy: [24, 34], sad: [24, 36] } },
  },
  'sunjelly': {
    baby: { head: { idle: [16, 9], sleep: [16, 11] }, neck: { idle: [16, 28], sleep: [16, 30] } },
    adult: { head: { idle: [24, 14], sleep: [24, 16], happy: [24, 13] }, neck: { idle: [24, 45], sleep: [24, 47], happy: [24, 44] } },
  },
  'bogalotl': {
    baby: { head: { idle: [16, 7], sleep: [16, 9], happy: [16, 6], sad: [16, 9] }, neck: { idle: [16, 26], sleep: [16, 28], happy: [16, 25], sad: [16, 28] } },
    adult: { head: { idle: [24, 8] }, neck: { idle: [24, 31], sleep: [24, 33], happy: [24, 30], sad: [24, 33] } },
  },
};
