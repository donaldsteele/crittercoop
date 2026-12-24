import { hash32 } from '../core/hash';
import type { CoopState, DiaryEntry, Pet, PetLife } from '../core/types';
import { LEAGUE_TIER_NAMES, PLAY_GAMES, TRAITS, getFestival, getPlace, getSeason, getSpecies } from '../data';
import { ARRIVED_COPY, ARRIVED_EGG, DK, TRIP_EGG, TRIP_SCARED, TRIP_TRINKET } from '../data/diaryKinds';
import { getHat } from '../data/hats';
import { PLACE_NAMES } from './gameNightText';

// Words for the pet diary (v0.13.0). Entries store only numbers; the pet's voice is written here, when it is shown.

const BOND_WORDS: Record<number, readonly [string, string]> = {
  1: ["We're friends now.", 'We became friends today.'],
  2: ["We're close now. I learned a trick!", 'We got closer today. I learned a trick!'],
  3: ['I trust you so much now.', 'We trust each other now.'],
  4: ["We're best friends now.", 'We became best friends today!'],
};

const pick = <T,>(e: DiaryEntry, options: readonly T[]): T => options[hash32('diary', e.at, e.k) % options.length]!;
const traitName = (id: number | undefined): string => (TRAITS.find((t) => t.id === id)?.name ?? 'different').toLowerCase();

/** What a trip found, as the end of a sentence about the place. */
function tripLine(e: DiaryEntry): string {
  const place = getPlace(e.a ?? 0)?.name ?? 'somewhere new';
  const flags = e.b ?? 0;
  const egg = (flags & TRIP_EGG) !== 0, shiny = (flags & TRIP_TRINKET) !== 0;
  const found = egg && shiny ? ' and found something shiny and an egg!' : egg ? ' and found an egg!' : shiny ? ' and found something shiny!' : '.';
  const times = (e.n ?? 1) > 1 ? ` I went ${e.n} times today.` : '';
  const base = pick(e, [`I explored ${place}`, `I went to ${place}`, `I had an adventure at ${place}`]) + found;
  if (flags & TRIP_SCARED) return `${base} Something there scared me a little, but I'm okay.${times}`;
  return base + times;
}

/** A team trip: the friend is named by the report that ended when the entry was made, else "a friend". */
function teamTripLine(e: DiaryEntry, pet: Pet, coop: CoopState): string {
  const place = getPlace(e.a ?? 0)?.name ?? 'somewhere new';
  const n = e.n ?? 1;
  const friend = coop.reports?.find((r) => r.petId === pet.id && r.friend && r.endsAt === e.at)?.friend?.name ?? 'a friend';
  const flags = e.b ?? 0;
  const egg = (flags & TRIP_EGG) !== 0, shiny = (flags & TRIP_TRINKET) !== 0;
  const found = egg && shiny ? ' We found something shiny and an egg!' : egg ? ' We found an egg!' : shiny ? ' We found something shiny!' : '';
  const tail = found + (flags & TRIP_SCARED ? " Something there scared me a little, but I'm okay." : '');
  if (n > 1) return `I went on ${n} team trips to the ${place} today!${tail}`;
  const base = pick(e, [`I went on a team trip to the ${place} with ${friend}!`, `I went on a team trip to the ${place} with ${friend}! What a day.`]);
  return base + tail;
}

function sparLine(e: DiaryEntry): string {
  const n = e.n ?? 1;
  if (e.a === 1) {
    if (n > 1) return pick(e, [`I won ${n} spars today!`, `${n} spars today, and I won every one!`]);
    return pick(e, ['I won a spar today!', 'I won a spar. I felt so strong!']);
  }
  if (n > 1) return pick(e, [`I lost ${n} spars today, but I kept trying.`, `${n} tough spars today. I will do better next time.`]);
  return pick(e, ['I lost a spar today, but I tried my best.', "I lost a spar. Next time I'll do better."]);
}

function leagueLine(e: DiaryEntry): string {
  if (e.b === 1) return pick(e, ["I'm the Spar League champion!", 'I beat every tier of the Spar League. I am the champion!']);
  const tier = LEAGUE_TIER_NAMES[(e.a ?? 0) - 1];
  if (!tier) return 'I beat a tier of the Spar League!';
  return pick(e, [`I beat the ${tier} tier of the Spar League!`, `I cleared the ${tier} tier in the Spar League!`]);
}

function gameNightLine(e: DiaryEntry): string {
  const place = e.a as keyof typeof PLACE_NAMES;
  if (!(place in PLACE_NAMES)) return `I played at Game night!${e.b ? ` There were ${e.b} pets!` : ''}`;
  const size = e.b ? ` There were ${e.b} pets!` : '';
  if (place === 1) return `I was Champion of Game night!${size}`;
  const word = PLACE_NAMES[place];
  return pick(e, [`I made the ${word} at Game night.${size}`, `I played at Game night and made the ${word}.${size}`]);
}

function arrivedLine(e: DiaryEntry, pet: Pet, home: string): string {
  const coop = pet.origin.coopName; // where the pet came from: the sender's coop
  if (e.a === ARRIVED_COPY) return pick(e, [`I came from ${coop}'s coop to live at ${home}!`, `I left ${coop}'s coop and moved into ${home}!`]);
  if (e.a === ARRIVED_EGG) return pick(e, [`I hatched from an egg ${coop} sent!`, `I was an egg ${coop} sent, and now I've hatched!`]);
  return pick(e, ['I hatched today! Everything is so big.', 'I hatched today! Hello, world.']);
}

/** The pet's line for one entry, or null for a kind this version doesn't know. */
export function diaryLine(e: DiaryEntry, pet: Pet, coop: CoopState): string | null {
  switch (e.k) {
    case DK.arrived: return arrivedLine(e, pet, coop.coopName);
    case DK.grew: return pick(e, ["I'm all grown up now!", 'I grew up today! I feel so tall.']);
    case DK.trip: return tripLine(e);
    case DK.teamTrip: return teamTripLine(e, pet, coop);
    case DK.ranAway: return pick(e, ['Nobody played with me, so I went off on my own for a bit.', 'I felt lonely, so I went off on my own for a bit.']);
    case DK.cameBack: return pick(e, ['I came home. I missed everyone.', "I'm back home. It's good to see you."]);
    case DK.trait: return pick(e, [`I don't feel so ${traitName(e.a)} any more. I feel ${traitName(e.b)}!`, `I used to feel ${traitName(e.a)}, but now I feel ${traitName(e.b)}.`]);
    case DK.bond: { const w = BOND_WORDS[e.a ?? 0]; return w ? pick(e, w) : 'We grew closer today.'; }
    case DK.medal: {
      const game = PLAY_GAMES.find((g) => g.id === e.a)?.name ?? 'a game';
      const tier = e.b === 2 ? 'gold' : 'silver';
      return pick(e, [`I won a ${tier} medal at ${game}!`, `A ${tier} medal at ${game}! I'm so proud.`]);
    }
    case DK.hat: return (e.n ?? 1) > 1 ? `I tried on ${e.n} new hats today!` : `I tried on my new ${getHat(e.a ?? 0)?.name ?? 'hat'}!`;
    case DK.spar: return sparLine(e);
    case DK.league: return leagueLine(e);
    case DK.gameNight: return gameNightLine(e);
    case DK.parent: {
      const species = getSpecies(e.a ?? 0)?.name;
      if (!species) return "I'm going to be a parent!";
      const art = /^[aeiou]/i.test(species) ? 'an' : 'a';
      return pick(e, [`I'm going to be a parent! ${art[0]!.toUpperCase()}${art.slice(1)} ${species} egg is on its way.`, `We have ${art} ${species} egg. I'm going to be a parent!`]);
    }
    case DK.moved: return pick(e, ['We moved to a new phone. Same coop, new view.', 'We moved to a new phone. Everything came with us!']);
    case DK.started: return 'I started a diary today!';
    case DK.festival: { const f = getFestival(e.a ?? 0); return f ? `We had the ${f.name} at the coop!` : 'We had a festival at the coop!'; }
    case DK.season: return getSeason(e.a ?? 0)?.diary ?? 'The season changed!';
    case DK.decor: return 'We made the coop extra cosy!';
    default: return null;
  }
}

/** A short local date, "Dec 8". */
export const diaryDate = (at: number): string => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** A local month heading, "December 2026". */
export const diaryMonth = (at: number): string => new Date(at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** Entries this version can show, newest first (a later array position wins a tie), each with its position in `life.diary`. */
export function visibleDiary(life: PetLife): { entry: DiaryEntry; index: number }[] {
  const known = new Set<number>(Object.values(DK));
  return (life.diary ?? [])
    .map((entry, index) => ({ entry, index }))
    .filter((r) => known.has(r.entry.k))
    .sort((x, y) => y.entry.at - x.entry.at || y.index - x.index);
}
