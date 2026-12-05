import type { StatKey } from './stories';

export interface SimpleDef { id: number; key: string; name: string }

export const GAMES: readonly SimpleDef[] = [
  { id: 1, key: 'snack-catch', name: 'Snack Catch' },
  { id: 2, key: 'hop', name: 'Hop' },
  { id: 3, key: 'match', name: 'Match' },
];

/** Games added after the freeze. Not in GAMES, so not in pet generation, share codes or backups. */
export const EXTRA_GAMES: readonly SimpleDef[] = [
  { id: 4, key: 'dance', name: 'Dance Off' },
  { id: 5, key: 'visitors', name: 'Visitors' },
  { id: 6, key: 'copy', name: 'Copy Me' },
  { id: 7, key: 'bop', name: 'Burrow Bop' },
  { id: 8, key: 'stack', name: 'Rock Stack' },
];

/** Every game the Play screen offers. */
export const PLAY_GAMES: readonly SimpleDef[] = [...GAMES, ...EXTRA_GAMES];

export type GameKey = 'snack-catch' | 'hop' | 'match' | 'dance' | 'visitors' | 'copy' | 'bop' | 'stack';
export interface GameInfo { id: number; stat: StatKey; blurb: string }

/** Mini-game metadata, keyed by the frozen GAMES keys. */
export const GAME_INFO: Record<GameKey, GameInfo> = {
  'snack-catch': { id: 1, stat: 'speed', blurb: 'Catch the falling snacks. Dodge the pebbles.' },
  hop: { id: 2, stat: 'brawn', blurb: 'Hop over logs and rocks.' },
  match: { id: 3, stat: 'wits', blurb: 'Turn over cards and find the pairs.' },
  dance: { id: 4, stat: 'charm', blurb: 'Hit the notes as they reach the line.' },
  visitors: { id: 5, stat: 'charm', blurb: 'Give each visitor the snack it wants.' },
  copy: { id: 6, stat: 'wits', blurb: 'Watch the pads light up, then repeat them.' },
  bop: { id: 7, stat: 'speed', blurb: 'Bop the moles as they pop up. Leave the bees alone.' },
  stack: { id: 8, stat: 'brawn', blurb: 'Drop each swinging rock on the stack. Build it high.' },
};

export function gameKeyOf(id: number): GameKey | undefined {
  return (Object.keys(GAME_INFO) as GameKey[]).find((k) => GAME_INFO[k].id === id);
}

/** Card and snack face names, face index 0..5. */
export const SNACK_FACES: readonly string[] = ['Berry', 'Fish', 'Honey', 'Beetle', 'Cake', 'Puff'];
