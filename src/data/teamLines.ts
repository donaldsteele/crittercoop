export interface TeamLineDef { id: number; key: string; kind: 'aside' | 'home'; text: string }

/**
 * Lines for team trips (v0.14.0), where a friend's pet goes along: `aside` lines are one moment on the way, `home`
 * lines end the trip. `{name}` is your pet, `{friend}` the friend's pet. Append-only: ids and keys are never changed or
 * reused.
 */
export const TEAM_LINES: readonly TeamLineDef[] = [
  { id: 1, key: 'aside1', kind: 'aside', text: '{name} and {friend} took turns leading the way through the {place}.' },
  { id: 2, key: 'aside2', kind: 'aside', text: '{friend} showed {name} a snack spot only a good friend would share.' },
  { id: 3, key: 'aside3', kind: 'aside', text: '{name} and {friend} sat side by side for a little rest in the {place}.' },
  { id: 4, key: 'aside4', kind: 'aside', text: '{friend} waited for {name} at the tricky bit, then they crossed together.' },
  { id: 5, key: 'aside5', kind: 'aside', text: '{name} told {friend} all about the coop, and {friend} listened.' },
  { id: 6, key: 'home1', kind: 'home', text: '{name} waved goodbye to {friend} and trotted home, full of stories.' },
  { id: 7, key: 'home2', kind: 'home', text: '{name} and {friend} walked back from the {place} together, then went their own ways home.' },
  { id: 8, key: 'home3', kind: 'home', text: '{name} came home a little tired and very happy, still thinking of {friend}.' },
];
