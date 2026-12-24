import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import type { SfxName } from '../audio/sfx';
import type { CoopEvent } from '../core/coop';
import type { CoopState, Pet } from '../core/types';
import { shortIdOf } from '../core/generate';
import { FOODS, getDecor, getSpecies, isHybrid, seasonOfFood } from '../data';
import { hybridHatchText } from './combineText';
import { decorSnackText } from './decorText';
import { driftText } from './growthText';
import { placeName } from './questText';
import { snackText } from './seasonText';
import { lastEvents } from './state';

const TOAST_MS = 5000;

/** The hatch has already registered `pet`: it's the first of its species if no one else in the registry is. */
function firstOfSpecies(c: CoopState, pet: Pet): boolean {
  const self = shortIdOf(pet.id);
  return !Object.values(c.registry).some((r) => r.speciesId === pet.genes.speciesId && r.shortId !== self);
}

export function eventText(e: CoopEvent, c: CoopState): string {
  if (e.type === 'treat') {
    const food = FOODS.find((f) => f.id === e.foodId)?.name ?? 'a snack';
    const extra = e.extra === undefined ? undefined : FOODS.find((f) => f.id === e.extra);
    const season = e.extra === undefined ? undefined : seasonOfFood(e.extra);
    const snack = extra && season ? snackText(food, extra.name, season) : `A snack arrived: ${food}!`;
    const piece = e.decor === undefined ? undefined : getDecor(e.decor);
    return piece ? `${snack} ${decorSnackText(piece.name)}` : snack;
  }
  const pet = c.pets[e.petId]?.pet;
  const name = pet?.name ?? 'A pet';
  if (e.type === 'returned') {
    if (e.kind === 'search') return `You found ${name}!`;
    const report = c.reports?.find((r) => r.id === e.reportId);
    return `${name} is back from ${report ? placeName(report.placeId) : 'a trip'}!`;
  }
  if (e.type === 'ran-away') return `${name} ran away and left a note.`;
  if (e.type === 'grew') return `${name} grew up!`;
  if (e.type === 'drifted') return driftText(name, e.to);
  if (e.type === 'hatched') {
    const speciesId = pet?.genes.speciesId;
    const species = speciesId !== undefined && isHybrid(speciesId) ? getSpecies(speciesId) : undefined;
    const hatched = species && pet ? hybridHatchText(name, species.name, firstOfSpecies(c, pet)) : `${name} hatched!`;
    return e.place === 'meadow' ? `${hatched} The coop is full, so they're resting in the Meadow.` : hatched;
  }
  return e satisfies never;
}

/** One sound for a batch of events: the most notable one wins. */
export function eventSound(events: CoopEvent[]): SfxName {
  const has = (type: CoopEvent['type']): boolean => events.some((e) => e.type === type);
  if (has('hatched')) return 'hatch';
  if (has('grew')) return 'grow';
  if (has('ran-away')) return 'error';
  if (has('returned')) return 'return';
  if (has('drifted')) return 'tap';
  return 'feed';
}

/**
 * A short-lived message, with a sound, for the coop events no screen has shown yet (hatches, treats, returns,
 * runaways, growing up and drift). Showing them clears them, so each is shown once.
 */
export function useEventToast(c: CoopState): string | null {
  const events = lastEvents.value;
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (events.length === 0) return;
    lastEvents.value = [];
    setMessage(events.map((e) => eventText(e, c)).join(' '));
    sfx.play(eventSound(events));
  }, [events]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);
  return message;
}
