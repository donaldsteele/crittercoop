/**
 * How the player's keeper can look (v0.19.0). A saved look is four option indexes (CoopState.keeper), so these
 * tables are frozen at release and append-only: order and keys never change. What each option paints is art data
 * (render/keeperArt). This file imports nothing at runtime because scripts/build-sprites.mjs imports it.
 */
export interface KeeperOption { key: string; name: string }

export const KEEPER_SKINS: readonly KeeperOption[] = [
  { key: 'light', name: 'Light' },
  { key: 'warm', name: 'Warm' },
  { key: 'tan', name: 'Tan' },
  { key: 'deep', name: 'Deep' },
];

export const KEEPER_HAIRSTYLES: readonly KeeperOption[] = [
  { key: 'short', name: 'Short' },
  { key: 'long', name: 'Long' },
  { key: 'curly', name: 'Curly' },
  { key: 'tied', name: 'Tied up' },
];

export const KEEPER_HAIR_COLORS: readonly KeeperOption[] = [
  { key: 'dark', name: 'Dark' },
  { key: 'brown', name: 'Brown' },
  { key: 'ginger', name: 'Ginger' },
  { key: 'golden', name: 'Golden' },
  { key: 'silver', name: 'Silver' },
  { key: 'lilac', name: 'Lilac' },
];

export const KEEPER_SHIRTS: readonly KeeperOption[] = [
  { key: 'rose', name: 'Rose' },
  { key: 'teal', name: 'Teal' },
  { key: 'gold', name: 'Gold' },
  { key: 'leaf', name: 'Leaf' },
  { key: 'lilac', name: 'Lilac' },
  { key: 'orange', name: 'Orange' },
];
