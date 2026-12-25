// Words for the walkable Yard (v0.19.0).

export const FEED_ALL = 'Feed all';
export const PETS = 'Pets';
export const PLACES = 'Places';
export const BACKPACK = 'Backpack';
export const CLOSE = 'Close';
export const NEST = 'Nest';
export const NOTICEBOARD = 'Noticeboard';

export const FEED_NONE = 'No one is hungry and awake right now.';

export const NEST_EMPTY = 'No eggs in the nest right now.';
export const NO_PETS = 'No pets in the coop right now. Bring some back from the Meadow.';

export function feedAllText(n: number): string {
  return `Fed ${n} ${n === 1 ? 'pet' : 'pets'} some Chow.`;
}

/** "A", "A and B", "A, B and C". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The yard canvas's name: where the keeper is ("the nest") and who is near. */
export function worldLabel(where: string | undefined, near: readonly string[]): string {
  let s = 'The yard.';
  if (where) s += ` You are by ${where}.`;
  if (near.length > 0) s += ` Near you: ${joinNames(near)}.`;
  return s;
}

export function basketText(n: number): string {
  return `Basket: ${n} ${n === 1 ? 'egg' : 'eggs'}`;
}

/** What the keeper is "by", for worldLabel. */
export const WHERE: Readonly<Record<'nest' | 'board', string>> = { nest: 'the nest', board: 'the noticeboard' };

export const NEXT_NEWS = 'Next news';
export const TRIP_REPORT = 'Trip report';
export const MORE = 'More';

/** Where the news strip is: "1 of 3". */
export function newsCount(n: number, of: number): string {
  return `${n} of ${of}`;
}

export function patText(name: string): string {
  return `Pat ${name}`;
}
