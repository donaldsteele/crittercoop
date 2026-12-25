export type PlaceKey = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore' | 'old-orchard';

/** hazards are FEARS keys; trinkets are TRINKETS ids. */
export interface PlaceDef { id: number; key: PlaceKey; name: string; hazards: readonly [string, string]; trinkets: readonly number[] }

/** Expedition destinations. IDs are append-only. */
export const PLACES: readonly PlaceDef[] = [
  { id: 1, key: 'mossy-woods', name: 'Mossy Woods', hazards: ['bugs', 'being-alone'], trinkets: [1, 2, 3, 4] },
  { id: 2, key: 'crystal-caves', name: 'Crystal Caves', hazards: ['the-dark', 'ghosts'], trinkets: [5, 6, 7, 8] },
  { id: 3, key: 'cloud-peaks', name: 'Cloud Peaks', hazards: ['heights', 'thunder'], trinkets: [9, 10, 11, 12] },
  { id: 4, key: 'sunken-shore', name: 'Sunken Shore', hazards: ['water', 'loud-noises'], trinkets: [13, 14, 15, 16] },
  { id: 5, key: 'old-orchard', name: 'Old Orchard', hazards: ['heights', 'bugs'], trinkets: [17, 18, 19, 20] },
];

/** The Old Orchard's place id (v0.21.0): coop pets on a trip there roam the Orchard. */
export const ORCHARD_PLACE_ID: number = PLACES.find((p) => p.key === 'old-orchard')!.id;

/** Places a runaway can hide in. Append-only: a new place joins only by a new entry, so existing hideouts never move. */
export const HIDEOUT_PLACE_IDS: readonly number[] = [1, 2, 3, 4];

export function getPlace(id: number): PlaceDef | undefined {
  return PLACES.find((p) => p.id === id);
}
