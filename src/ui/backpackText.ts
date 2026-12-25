// Words for the backpack, where the Coop screen's header links and the old tab bar live now (v0.19.0).

/** The backpack's links, in order. Each switches the screen in memory, as the nav bar does. */
export const BACKPACK_LINKS: readonly { label: string; hash: string }[] = [
  { label: 'Journal', hash: '#/journal' },
  { label: 'Kitchen', hash: '#/kitchen' },
  { label: 'Meadow', hash: '#/meadow' },
  { label: 'Decorate', hash: '#/decorate' },
  { label: 'Game night', hash: '#/gamenight' },
  { label: 'Send a gift', hash: '#/gift' },
  { label: 'Adopt or paste a code', hash: '#/adopt' },
  { label: 'Move to a new phone', hash: '#/move/send' },
  { label: 'Settings', hash: '#/settings' },
];

export const PANTRY = 'Pantry';
export const DIARIES = 'Diary and postcards';
export const SPARRING = 'Sparring';

/** "2/4 pets": the pets in the coop out of its slots. */
export function petsText(n: number, slots: number): string {
  return `${n}/${slots} pets`;
}
