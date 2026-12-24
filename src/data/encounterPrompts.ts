export interface EncounterPromptDef { id: number; key: string; text: string }

/**
 * The situation line shown while an encounter waits for the player's choice, one row per ENCOUNTERS key. Each hints
 * at the stat that helps. Append-only: ids and keys are never changed or reused, and neither is a row's text.
 */
export const ENCOUNTER_PROMPTS: readonly EncounterPromptDef[] = [
  { id: 1, key: 'butterfly', text: 'A butterfly flutters past! {name} wants to follow it.' },
  { id: 2, key: 'stream-hop', text: 'A stream with stepping stones! {name} eyes the gaps.' },
  { id: 3, key: 'hollow-race', text: 'A squirrel dares {name} to a race up the hollow log!' },
  { id: 4, key: 'stuck-log', text: 'A heavy log blocks the path!' },
  { id: 5, key: 'beetle-swarm', text: 'A trail of beetles crosses the path. {name} freezes and looks for a clever way round.' },
  { id: 6, key: 'quiet-glade', text: 'The glade is very quiet. {name} feels all alone.' },
  { id: 7, key: 'riddle-wall', text: 'A riddle is carved into the wall. {name} squints at it.' },
  { id: 8, key: 'echo-maze', text: 'Echoes bounce all around. Which way is out?' },
  { id: 9, key: 'crystal-puzzle', text: 'Glowing crystals sit in a jumble. They look like they fit together.' },
  { id: 10, key: 'rock-fall', text: 'A boulder has tumbled into the tunnel!' },
  { id: 11, key: 'lamp-out', text: 'The lamp flickers out. {name} is in the dark.' },
  { id: 12, key: 'ghost-glow', text: 'A pale glow drifts out of the wall. {name} trembles.' },
  { id: 13, key: 'steep-path', text: 'The path ahead is steep and long.' },
  { id: 14, key: 'snow-drift', text: 'A big snow drift fills the trail.' },
  { id: 15, key: 'boulder-gate', text: 'A huge boulder blocks the trail. It might budge with a really big shove.' },
  { id: 16, key: 'goat-chat', text: 'A mountain goat eyes {name} from a ledge.' },
  { id: 17, key: 'rope-bridge', text: 'A wobbly rope bridge sways over a drop. {name} gulps. Best to cross it quick, before looking down!' },
  { id: 18, key: 'storm-cloud', text: 'Thunder rumbles and the sky turns dark. {name} needs a smart plan before the storm breaks.' },
  { id: 19, key: 'crab-chat', text: 'A crab waves a claw at {name}.' },
  { id: 20, key: 'gull-song', text: 'The gulls are singing! {name} wants to join in.' },
  { id: 21, key: 'tide-pool', text: 'A shy starfish hides in a tide pool.' },
  { id: 22, key: 'sandcastle', text: 'The tide is coming in, and {name} has a sandcastle to plan.' },
  { id: 23, key: 'wave-rush', text: 'A big wave is rushing in fast! Can {name} outrun it?' },
  { id: 24, key: 'foghorn', text: 'The foghorn is about to boom, right beside {name}! It will take a strong, steady march to get past.' },
  { id: 25, key: 'windfall', text: 'A giant windfall apple blocks the path. It will take a good shove.' },
  { id: 26, key: 'stuck-cart', text: 'A wheelbarrow is stuck fast in the mud!' },
  { id: 27, key: 'apple-shake', text: 'The best fruit hangs high. Maybe a big shake of the trunk?' },
  { id: 28, key: 'scarecrow', text: 'An old scarecrow leans over the path. {name} wonders if it is friendly.' },
  { id: 29, key: 'tall-ladder', text: 'A tall ladder leans on a tree. Up and down quick, before looking down!' },
  { id: 30, key: 'wasp-tree', text: 'One tree is buzzing loudly. {name} needs a clever way round.' },
];

export const getEncounterPrompt = (key: string): string | undefined => ENCOUNTER_PROMPTS.find((r) => r.key === key)?.text;
