import { FOODS, SPEECH_STYLES, TRAITS } from '../data';
import type { Reaction } from './care';
import type { Rng } from './rng';
import type { Pet, PetEntry } from './types';

export type SpeechContext = 'greet' | 'idle' | 'hungry' | 'tired' | 'bored' | Reaction;

const LINES: Record<SpeechContext, readonly string[]> = {
  greet: ['Oh, hello, friend.', '{name} is here. Hi hi.', 'You came back. Splendid.', 'Hello there. I saved you a spot.'],
  idle: ['Nice day for sitting.', 'I wonder what clouds taste like.', 'Just {name}, being {name}.', 'Is it snack time yet?', 'The floor is very floor-ish.'],
  hungry: ['My tummy is grumbling.', 'Do I smell {food}? Please say yes.', '{name} needs a snack.', 'So hungry I could nibble a pebble.'],
  tired: ['My eyes are heavy.', 'Nap time is calling {name}.', 'Everything is getting blurry.', 'Is it bedtime yet?'],
  bored: ['Nothing to do. Nothing at all.', 'Play with me?', '{name} is bored. Dreadfully.', 'I counted the ceiling twice.'],
  yum: ['Yum, thank you.', 'That hit the spot.', 'Nom nom nom.', 'Delicious. More, someday.'],
  love: ['{food}! My favourite!', 'You remembered {food}!', 'Best. Snack. Ever.', '{name} is melting with joy.'],
  yuck: ['Bleh. Not that one.', '{name} refuses. Politely.', 'Yuck. Hard no.', 'My tongue says no thank you.'],
  full: ['I could not eat another bite.', 'Too full. Like a tiny balloon.', '{name} is stuffed.', 'Maybe later. I am round enough.'],
  happy: ['That feels wonderful.', 'Again, please.', 'Wheee.', '{name} is happy.'],
  sleepy: ['Zzz. Night night.', 'Time to curl up.', '{name} is off to dreamland.', 'Blankets, here I come.'],
  awake: ['Good morning, world.', 'I am up. Mostly.', 'Stretch. Yawn. {name} is back.', 'Did I miss anything?'],
  'too-tired': ['Too sleepy to play.', 'My legs have gone wobbly.', '{name} needs a rest first.', 'Maybe after a nap.'],
  perky: ['Whoa, I feel zippy.', 'Energy! Tiny sparks of it.', '{name} is bouncing already.', 'That woke me right up.'],
  'not-tired': ['I am wide awake, thanks.', 'Not sleepy yet. Save it for later.', '{name} has energy to spare.', 'Maybe when I yawn.'],
};

/** Idle lines keyed by quirk id (QUIRKS ids 1..8). */
const QUIRK_LINES: Record<number, readonly string[]> = {
  1: ['Not to beg, but I am free for dinner.', 'I am watching your snack. Politely.', 'Just one crumb. A small one.'],
  2: ['I could nap right here. And here.', '{name} fell asleep standing. Almost.', 'Any spot is a bed if you try.'],
  3: ['Ooh, something shiny. Mine now.', 'I have a stash. Do not ask where.', 'Shiny things make me feel rich.'],
  4: ['Is that new? I will hide for now.', '{name} is not here. Hush.', 'New things are scary. Let me peek.'],
  5: ['Ah. Ah. Ah-choo! Flowers.', 'Do flowers always tickle?', 'Pollen is plotting against {name}.'],
  6: ['Hmm hm hmmm, la la.', 'I am humming. Do not mind me.', 'Mm-mm-hmm. Catchy, no?'],
  7: ['Look at this pebble. Look at it.', 'I found a good one. Round.', 'Pebble number twelve. Lovely.'],
  8: ['One, two, three. Three clouds.', 'There are seven bricks. I checked.', 'Counting: still too many to count.'],
};

/** Greeting and idle lines of the drift traits, keyed by trait key. */
const TRAIT_LINES: Record<string, readonly string[]> = {
  aloof: ['Oh. You again.', 'I was fine on my own, thanks.', '{name} is busy. Being busy.'],
  clingy: ["Don't go anywhere, okay?", 'Stay a bit longer? Please?', '{name} missed you. So much.'],
};

export function speechContextFor(entry: PetEntry): SpeechContext {
  const { hunger, fun, energy } = entry.life.needs;
  const lowest = Math.min(hunger, fun, energy);
  if (lowest >= 30) return 'idle';
  if (lowest === hunger) return 'hungry';
  if (lowest === fun) return 'bored';
  return 'tired';
}

function fill(line: string, pet: Pet): string {
  const food = FOODS.find((f) => f.id === pet.genes.favFood)?.name ?? 'snacks';
  return line.replaceAll('{name}', pet.name).replaceAll('{food}', food);
}

const stripEnd = (s: string): string => s.replace(/[.!?…\s]+$/, '');

export function say(pet: Pet, context: SpeechContext, rng: Rng): string {
  if (context === 'greet' || context === 'idle') {
    const lines = pet.genes.traits.map((id) => TRAIT_LINES[TRAITS.find((t) => t.id === id)?.key ?? '']).find((l) => l !== undefined);
    if (lines && rng.chance(0.3)) return voice(pet, rng.pick(lines), rng);
  }
  const quirk = QUIRK_LINES[pet.genes.quirk];
  const base = context === 'idle' && quirk && rng.chance(0.3) ? quirk : LINES[context];
  return voice(pet, rng.pick(base), rng);
}

/** A line (with `{name}` and `{food}` filled in) in the pet's speech style. */
export function voice(pet: Pet, raw: string, rng: Rng): string {
  const line = fill(raw, pet);
  const style = SPEECH_STYLES.find((s) => s.id === pet.genes.speech)?.key;
  switch (style) {
    case 'cheerful': return `${stripEnd(line)}!`;
    case 'sleepy': return `${stripEnd(line).toLowerCase()}…`;
    case 'shouty': return line.toUpperCase();
    case 'soft': return `…${line.toLowerCase()}`;
    case 'formal': return `Ahem. ${line}`;
    case 'chatty': return `${line} ${fill(rng.pick(LINES.idle), pet)}`;
    default: return line;
  }
}
