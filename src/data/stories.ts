// Expedition story copy. Templates use {name} {place} {fear} {food} {trinket} {species} {trait}.

import type { PlaceKey } from './places';

export type StatKey = 'brawn' | 'speed' | 'wits' | 'charm';
export const STAT_KEYS: readonly StatKey[] = ['brawn', 'speed', 'wits', 'charm'];
export interface EncounterDef { key: string; stat: StatKey; fearKey?: string; win: string; lose: string }

function e(key: string, stat: StatKey, win: string, lose: string, fearKey?: string): EncounterDef {
  return fearKey ? { key, stat, fearKey, win, lose } : { key, stat, win, lose };
}

export const ENCOUNTERS: Record<PlaceKey, readonly EncounterDef[]> = {
  'mossy-woods': [
    e('butterfly', 'speed', '{name} chased a butterfly all the way to a berry bush.', '{name} got distracted by a butterfly and forgot what they were doing.'),
    e('stream-hop', 'speed', '{name} hopped across the stream on seven stepping stones.', '{name} slipped off the third stone and sat in the stream, dripping.'),
    e('hollow-race', 'speed', '{name} raced a squirrel up a hollow log and won by a whisker.', '{name} ran in circles while the squirrel zipped away.'),
    e('stuck-log', 'brawn', '{name} pushed a heavy log aside and found a shortcut.', '{name} pushed and pushed, but the log did not budge.'),
    e('beetle-swarm', 'wits', '{name} spotted the beetles early and tiptoed round them.', '{name} wandered right into the beetles and wriggled out, itchy.', 'bugs'),
    e('quiet-glade', 'charm', '{name} made friends with a shy hedgehog in a quiet glade.', '{name} wandered a long, quiet path and felt very alone.', 'being-alone'),
  ],
  'crystal-caves': [
    e('riddle-wall', 'wits', '{name} solved the riddle on the wall and a hidden door popped open.', '{name} stared at the riddle until it was time to move on.'),
    e('echo-maze', 'wits', '{name} followed the echoes and found the way out of the maze.', '{name} followed an echo in a circle and ended up back at the start.'),
    e('crystal-puzzle', 'wits', '{name} slid the glowing crystals into the right order.', '{name} jumbled the crystals and made them hum off-key.'),
    e('rock-fall', 'brawn', '{name} shoved a boulder aside and cleared the tunnel.', '{name} tried to lift a boulder and sat down with a thump.'),
    e('lamp-out', 'wits', '{name} found a glowing shard and lit the whole tunnel.', '{name} shuffled along the tunnel with eyes squeezed shut.', 'the-dark'),
    e('ghost-glow', 'charm', '{name} waved at a pale glow, and it twirled away giggling.', '{name} saw a pale glow drift by and hid behind a rock.', 'ghosts'),
  ],
  'cloud-peaks': [
    e('steep-path', 'brawn', '{name} climbed the steep path one proud step at a time.', '{name} puffed and panted halfway up, then took a long rest.'),
    e('snow-drift', 'brawn', '{name} plowed through a snow drift like a little bulldozer.', '{name} got stuck in a snow drift up to the ears.'),
    e('boulder-gate', 'brawn', '{name} heaved a boulder off the trail and cheered.', '{name} leaned on a boulder, and the boulder won.'),
    e('goat-chat', 'charm', '{name} chatted with a mountain goat who shared a shortcut.', '{name} bleated at a goat, and the goat was not impressed.'),
    e('rope-bridge', 'speed', '{name} dashed over the wobbly rope bridge without looking down.', '{name} crept along the rope bridge one wobbly step at a time.', 'heights'),
    e('storm-cloud', 'wits', '{name} spotted a cave and ducked in before the storm broke.', '{name} got caught in a storm, and the sky rumbled and rumbled.', 'thunder'),
  ],
  'sunken-shore': [
    e('crab-chat', 'charm', '{name} made friends with a crab who waved a claw hello.', '{name} waved at a crab, and the crab scuttled off in a huff.'),
    e('gull-song', 'charm', '{name} sang along with the gulls and got a ride on the breeze.', '{name} sang a bit off-key, and the gulls flew away.'),
    e('tide-pool', 'charm', '{name} sweet-talked a shy starfish out of a tide pool.', '{name} peeked into a tide pool, and nobody peeked back.'),
    e('sandcastle', 'wits', '{name} built a sandcastle with a moat that actually worked.', '{name} built a sandcastle, and a wave said hello to it.'),
    e('wave-rush', 'speed', '{name} splashed through the shallows and kept their toes dry.', '{name} got a big wave right in the face. Splutter!', 'water'),
    e('foghorn', 'brawn', '{name} marched past the booming foghorn with a straight back.', '{name} jumped a mile when the foghorn went BOOM.', 'loud-noises'),
  ],
  'old-orchard': [
    e('windfall', 'brawn', '{name} rolled a giant windfall apple off the path with one big push.', '{name} pushed the giant apple, and it rolled right back.'),
    e('stuck-cart', 'brawn', '{name} heaved the wheelbarrow out of the mud. Squelch!', '{name} tugged at the wheelbarrow and sat down in the mud.'),
    e('apple-shake', 'brawn', '{name} shook the tree, and fruit came tumbling down.', '{name} shook the tree, and only one leaf fell. On their nose.'),
    e('scarecrow', 'charm', '{name} said hello to the old scarecrow, and a crow dropped them a gift.', '{name} waved at the scarecrow, and its hat fell off. Oops.'),
    e('tall-ladder', 'speed', '{name} scampered up the ladder and back down before looking.', '{name} froze halfway up the ladder and came down one rung at a time.', 'heights'),
    e('wasp-tree', 'wits', '{name} heard the buzzing early and took the long way round.', '{name} wandered under the buzzing tree and ran off, swatting.', 'bugs'),
  ],
};

/** One line per rollable trait, plus the two drift traits (aloof, clingy), keyed by trait key. */
export const ASIDES: Record<string, string> = {
  greedy: '{name} stuffed every pocket with snacks, just in case.',
  lazy: '{name} found a sunny spot and took a very long break.',
  brave: '{name} marched ahead without a single worry.',
  shy: '{name} peeked out from behind a leaf before saying hello.',
  dramatic: '{name} gasped, twirled, and told the whole {place} about it.',
  mischievous: '{name} swapped two pebbles for fun and giggled about it.',
  cheerful: '{name} hummed a happy tune the whole way.',
  cuddly: '{name} hugged a very surprised tree.',
  dreamy: '{name} stopped to watch the clouds and lost track of time.',
  grumpy: '{name} grumbled about the weather, but secretly enjoyed it.',
  curious: '{name} poked every nook and cranny and asked a hundred questions.',
  energetic: '{name} bounced along and never once slowed down.',
  picky: '{name} sniffed a snack and said, "Hmm, maybe."',
  clumsy: '{name} tripped over their own feet, then bounced right back up.',
  proud: '{name} struck a hero pose on a rock.',
  gentle: '{name} tiptoed past a sleeping snail so it would not wake.',
  chatty: '{name} told a passing breeze all about their day.',
  sneaky: '{name} slipped past without a sound.',
  sleepy: '{name} yawned so wide a tiny bug flew away.',
  playful: '{name} invented a new game and played it alone.',
  aloof: '{name} wandered off alone and pretended not to care.',
  clingy: '{name} kept looking back towards home the whole way.',
};

/** Shown when a fear gets the better of the pet, keyed by fear key. */
export const FEAR_LINES: Record<string, string> = {
  thunder: '{name} heard thunder and turned tail for home.',
  'the-dark': '{name} found it too dark and turned tail for home.',
  'being-alone': '{name} felt too alone and turned tail for home.',
  'loud-noises': '{name} heard a loud noise and turned tail for home.',
  water: '{name} saw all that water and turned tail for home.',
  heights: '{name} looked down, gulped, and turned tail for home.',
  bugs: '{name} spotted a bug and turned tail for home.',
  ghosts: '{name} thought they saw a ghost and turned tail for home.',
};

export const FIND_LINES = {
  egg: [
    '{name} spotted something round and speckled. It was an egg!',
    'Tucked in the {place}, {name} found a warm little egg.',
    '{name} found an egg and carried it home very carefully.',
  ],
  trinket: [
    '{name} found a {trinket} and tucked it away.',
    'Something shiny! {name} picked up a {trinket}.',
    '{name} brought back a {trinket} as a keepsake.',
  ],
  consolation: [
    '{name} found {food} to nibble on the way home.',
    'No treasure this time, but {name} found some {food}.',
    '{name} picked up some {food} for later.',
  ],
} as const;

export const HOME_LINES = {
  normal: [
    '{name} came home tired, happy and a little bit muddy.',
    '{name} is back from the {place} with a head full of stories.',
    '{name} trotted home and flopped down with a big sigh.',
  ],
  early: [
    '{name} came home early from the {place}, ready for a cuddle.',
    '{name} hurried home and hid under the blanket.',
    '{name} is back already and glad to be home.',
  ],
} as const;

/** Shown while a runaway pet is being searched for. */
export const SEARCH_LINES = [
  'You are looking for {name}. Footprints lead into the {place}.',
  'You hear a faint noise. Is that {name}?',
  'You found a tiny pawprint. {name} was here!',
  'You call {name} again. Something rustles nearby.',
] as const;

export const FOUND_LINES = [
  'You found {name}! They look sorry and very happy to see you.',
  '{name} peeked out and ran into your arms.',
  'There you are, {name}! Let us go home.',
] as const;

/** Notes a runaway pet leaves behind. First person. */
export const NOTE_LINES = [
  'Gone to the {place}. Nobody has played with me for ages. —{name}',
  'I got hungry and went looking for {food}. Back soon, maybe. —{name}',
  'It was lonely here, so I went to find a friend. —{name}',
  'I went to the {place} to find a {trinket}. —{name}',
  'I got a bit sad and needed a walk. Please come find me. —{name}',
  'I wanted an adventure. I was a little bit scared of {fear}, but I went anyway. —{name}',
] as const;

/** A decoration found on a trip (v0.18.0). */
export const DECOR_FIND_LINE = '{name} found {decor} for the coop!';

/** 'a Kite', 'an Owl'. */
export const withArticle = (name: string): string => `${/^[AEIOU]/i.test(name) ? 'an' : 'a'} ${name}`;

/** A seasonal find on a trip (v0.17.0). */
export const SEASON_FIND_LINE = '{name} found {food}, fresh for {season}!';

type StoryVar = 'name' | 'place' | 'fear' | 'food' | 'trinket' | 'species' | 'trait' | 'friend' | 'season' | 'decor';

/** Replaces each {var} with its value; a placeholder with no value is removed. */
export function fillStory(raw: string, vars: Partial<Record<StoryVar, string>>): string {
  return raw.replace(/\{(\w+)\}/g, (_m, k: string) => vars[k as StoryVar] ?? '');
}
