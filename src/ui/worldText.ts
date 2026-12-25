import type { AreaKey } from '../world/area';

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

/** Each area's name, as the canvas label opens with it and as "Go to …" announces it. */
export const AREA_NAME: Readonly<Record<AreaKey, string>> = { yard: 'The yard.', meadow: 'The meadow.', orchard: 'The orchard.' };
export const MEADOW_EMPTY = 'Nobody is resting in the Meadow.';

/**
 * The world canvas's name: the area, where the keeper is ("the nest") and who is near. An empty Meadow says so.
 */
export function worldLabel(where: string | undefined, near: readonly string[], area: AreaKey = 'yard', meadowEmpty = false): string {
  let s = AREA_NAME[area];
  if (area === 'meadow' && meadowEmpty) s += ` ${MEADOW_EMPTY}`;
  if (where) s += ` You are by ${where}.`;
  if (near.length > 0) s += ` Near you: ${joinNames(near)}.`;
  return s;
}

export function basketText(n: number): string {
  return `Basket: ${n} ${n === 1 ? 'egg' : 'eggs'}`;
}

/** What the keeper is "by", for worldLabel. */
export const WHERE: Readonly<Record<'nest' | 'board' | 'bed' | 'pond' | 'forage' | 'pot' | 'toybox' | 'stall' | 'tree', string>> = {
  nest: 'the nest',
  board: 'the noticeboard',
  bed: 'the garden',
  pond: 'the pond',
  forage: 'a bush',
  pot: 'the cooking pot',
  toybox: 'the toy box',
  stall: 'the festival stall',
  tree: 'a fruit tree',
};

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

// Gathering in the yard (v0.20.0).

export const GARDEN = 'Garden';
export const POND = 'Pond';
export const BUSHES = 'Bushes';
export const POT = 'Cooking pot';
export const TOY_BOX = 'Toy box';

/** A long wait: "1 h 30 min", "2 min", "under a minute". */
export function waitText(ms: number): string {
  const mins = Math.floor(ms / 60_000);
  if (!(mins >= 1)) return 'under a minute';
  const h = Math.floor(mins / 60);
  return h >= 1 ? `${h} h ${mins % 60} min` : `${mins} min`;
}

export const GARDEN_BED = 'Garden bed';
export const BED_EMPTY = 'This bed is empty.';
export const PLANT = 'Plant berries';
export const BED_DRY = 'Seeds are in. They need water.';
export const WATER = 'Water';
export const bedGrowingText = (ms: number): string => `Growing. Ripe in ${waitText(ms)}.`;
export const BED_RIPE = 'Ripe berries!';
export const PICK = 'Pick';
export const PLAY_BERRY_PATCH = 'Play Berry Patch';

export const BUSH = 'Bush';
export const BUSH_READY = 'Something might be hiding in here.';
export const SEARCH = 'Search';
export const bushBareText = (ms: number): string => `Nothing left. It grows back in ${waitText(ms)}.`;
export const PLAY_FORAGE = 'Play Forage';

export const POND_IDLE = 'Cast your line and wait for a bite.';
export const CAST = 'Cast';
export const POND_WAITING = 'Waiting for a bite…';
export const REEL_IN = 'Reel in';
export const POND_BITE = 'A bite! Reel in now!';
export const POND_EARLY = 'Too soon. The fish swam off.';
export const POND_LATE = 'It got away.';
export const PLAY_POND = 'Play Pond';

export const TOY_BOX_HINT = 'Who wants to play?';
export const TOY_BOX_NAPPING = 'Everyone is napping right now.';

export const TOSS = 'Toss a ball';

// Out of the yard (v0.21.0).

export const GO_YARD = 'Go to the Yard';
export const GO_MEADOW = 'Go to the Meadow';
export const GO_ORCHARD = 'Go to the Orchard';
export const RESTING = 'Resting in the Meadow';
export const TREES = 'Fruit trees';
export const STALL = 'Festival stall';
export const DECORATE = 'Decorate';

export const TREE = 'Fruit tree';
export const TREE_READY = 'Ripe fruit hangs from the branches.';
export const SHAKE = 'Shake';
export const treeBareText = (ms: number): string => `Nothing left. It grows back in ${waitText(ms)}.`;
