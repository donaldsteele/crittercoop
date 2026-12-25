import type { Gate } from './area';
import type { WorldThing } from './yard';

// Art data, not frozen, never in a save: the Old Orchard's layout (v0.21.0).
//
// A fenced orchard, 24 × 18 tiles, with a low bank along the back. The five fruit trees stand in two neat, staggered rows
// (three above, two below) with open grass lanes between them; a short worn path leads in from the Meadow gate (left edge,
// rows 9–10) and fades into the grass. Old plain trees frame the top and bottom edges. The legend is YARD_LEGEND.

export const ORCHARD_ROWS: readonly string[] = [
  '------------------------',
  '|^^^^^^^^^^^^^^^^^^^^^^|',
  '|vvvvvvvvvvvvvvvvvvvvvv|',
  '|..,.........,......,..|',
  '|......................|',
  '|.,......,.......,.....|',
  '|......................|',
  '|..,.......,.......,...|',
  '|...,..................|',
  '<====,.................|',
  '<=====.,...............|',
  '|..,...................|',
  '|..,......,......,.....|',
  '|......................|',
  '|.,.......,.......,..,.|',
  '|......................|',
  '|..,.....,......,.....,|',
  '------------------------',
];

/** The five fruit trees, tree slots 0 to 4: three in the upper row, two in the lower, staggered. */
export const TREE_THINGS: readonly WorldThing[] = ([[5, 6], [11, 6], [17, 6], [8, 13], [14, 13]] as const).map(([tx, ty], slot) => ({
  id: `fruit-tree-${slot + 1}`, kind: 'fruit-tree', tx, ty, w: 1, h: 1, use: 'tree', slot,
}));

/** Old plain trees framing the orchard along the top and bottom edges; no use. */
const FRAME_TREES: readonly WorldThing[] = ([[2, 3], [6, 3], [10, 3], [14, 3], [18, 3], [21, 3], [3, 16], [7, 16], [11, 16], [15, 16], [19, 16], [22, 16]] as const)
  .map(([tx, ty], i) => ({ id: `orchard-tree-${i + 1}`, kind: 'tree', tx, ty, w: 1, h: 1 }));

export const ORCHARD_THINGS: readonly WorldThing[] = [...TREE_THINGS, ...FRAME_TREES];

/** The Meadow gate on the left edge, rows 9–10. */
export const ORCHARD_GATES: readonly Gate[] = [
  { tiles: [{ tx: 0, ty: 9 }, { tx: 0, ty: 10 }], to: 'meadow', arrive: { tx: 1, ty: 9 } },
];
