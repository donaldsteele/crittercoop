export interface TrinketDef { id: number; key: string; name: string; placeId: number }

function tr(id: number, key: string, placeId: number): TrinketDef {
  const name = key.split('-').map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ');
  return { id, key, name, placeId };
}

/** Keepsakes brought home from expeditions. IDs are append-only. */
export const TRINKETS: readonly TrinketDef[] = [
  tr(1, 'acorn-cap', 1), tr(2, 'clover-charm', 1), tr(3, 'snail-shell', 1), tr(4, 'owl-feather', 1),
  tr(5, 'glow-shard', 2), tr(6, 'geode', 2), tr(7, 'echo-stone', 2), tr(8, 'old-lantern', 2),
  tr(9, 'cloud-wisp', 3), tr(10, 'sky-feather', 3), tr(11, 'snow-crystal', 3), tr(12, 'kite-string', 3),
  tr(13, 'sea-glass', 4), tr(14, 'spiral-shell', 4), tr(15, 'pearl', 4), tr(16, 'message-bottle', 4),
  tr(17, 'blossom-sprig', 5), tr(18, 'firefly-jar', 5), tr(19, 'golden-leaf', 5), tr(20, 'tiny-mitten', 5),
];
