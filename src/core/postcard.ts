import { getPlace } from '../data';
import { DK } from '../data/diaryKinds';
import type { CoopState, PetEntry } from './types';

// Postcards (v0.13.0): what a pet's card can show. A postcard is an ordinary picture and stores nothing.

/** The scene behind the pet: the coop yard, or a trip spot the pet has visited. */
export type Backdrop = { kind: 'yard' } | { kind: 'spot'; placeId: number };

/** The longest caption, in code points. */
export const CAPTION_MAX = 40;

/** The yard, then every known place the pet's diary trips or current reports name, in place-id order. */
export function postcardBackdrops(entry: PetEntry, coop: CoopState): Backdrop[] {
  const ids = new Set<number>();
  for (const e of entry.life.diary ?? []) if (e.k === DK.trip && e.a !== undefined) ids.add(e.a);
  for (const r of coop.reports ?? []) if (r.petId === entry.pet.id) ids.add(r.placeId);
  const spots = [...ids].filter((id) => getPlace(id) !== undefined).sort((a, b) => a - b);
  return [{ kind: 'yard' }, ...spots.map((placeId): Backdrop => ({ kind: 'spot', placeId }))];
}

/** Trimmed and cut to CAPTION_MAX code points, so an emoji is never split. */
export function clampCaption(s: string): string {
  return Array.from(s.trim()).slice(0, CAPTION_MAX).join('').trim();
}

/** A diary line as a caption: whole if it fits, else cut back to a word with an ellipsis, within CAPTION_MAX. */
export function captionFromLine(line: string): string {
  const chars = Array.from(line.trim());
  if (chars.length <= CAPTION_MAX) return chars.join('');
  const cut = chars.slice(0, CAPTION_MAX - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Two or three captions for this backdrop, each at most CAPTION_MAX code points. */
export function captionSuggestions(entry: PetEntry, b: Backdrop): string[] {
  const name = entry.pet.name;
  const place = b.kind === 'spot' ? getPlace(b.placeId)?.name : undefined;
  const lines = place
    ? [`Greetings from the ${place}!`, `${name} says hi!`, 'Wish you were here!']
    : [`${name} says hi!`, 'Greetings from the coop!', 'Wish you were here!'];
  return lines.map(clampCaption);
}
