import type { Move } from '../core/sharecode';
import type { EffMove, SparBeat } from '../core/spar';
import type { FriendCodeError, SparRefusal } from '../core/sparOps';
import { SPAR_EVENTS } from '../data';
import { giftOrTeamNotice } from './giftText';
import { tiredHint } from './kitchenText';

// Copy for spar playback. The sim logs stable keys (src/core/spar.ts); this maps them to words.

export type SideNames = { a: string; b: string };

export const MOVE_NAMES: Record<Move, string> = { pounce: 'Pounce', guard: 'Guard', trick: 'Trick' };
const EFF_NAMES: Record<EffMove, string> = { ...MOVE_NAMES, flinch: 'Flinch' };

/** Moments, by key after `moment.`; `{x}` is the pet the moment belongs to. */
const MOMENTS: Record<string, string> = {
  fear: '{x} is scared stiff!',
  'brave-steady': "{x} isn't scared one bit.",
  doze: '{x} dozes off…',
  trip: '{x} trips over their own feet!',
  dramatic: '{x} plays to the crowd!',
  brave: '{x} charges in bravely!',
  sneaky: '{x} is extra sneaky.',
  proud: '{x} stands tall and proud.',
  energetic: '{x} is bursting with energy!',
  playful: '{x} bounces in, ready to play!',
  grumpy: "{x} is grumpy now. Look out!",
};

/** Winning lines, by `<winner move>-beats-<loser move>`; `{w}` won the clash, `{l}` lost it. */
const BEATS: Record<string, string> = {
  'pounce-beats-trick': "{w}'s Pounce cuts through {l}'s Trick!",
  'trick-beats-guard': "{w}'s Trick slips past {l}'s Guard!",
  'guard-beats-pounce': "{w}'s Guard stops {l}'s Pounce!",
};

const SAME: Record<Move, string> = {
  pounce: 'Pounce meets Pounce!',
  guard: 'Both hold their Guard!',
  trick: 'Trick against Trick!',
};

const SCORES: Record<string, string> = {
  none: 'No points this round.',
  hit: 'A point to {x}!',
  even: 'Dead even. No points.',
  luck: '{x} just edges it. A point!',
  critical: 'Critical! Two points to {x}!',
  standoff: '{x} holds firm. No points.',
};

const fillNames = (text: string, x: string, other: string): string =>
  text.replaceAll('{x}', x).replaceAll('{w}', x).replaceAll('{l}', other);

/** The narration line for one beat of the fight log. */
export function beatText(beat: SparBeat, names: SideNames): string {
  const side = beat.side ?? 'a';
  const x = names[side];
  const other = names[side === 'a' ? 'b' : 'a'];
  const [group = '', rest = ''] = beat.key.split(/\.(.*)/s);
  switch (group) {
    case 'event':
      return SPAR_EVENTS.find((e) => e.key === rest)?.text ?? 'Something happens!';
    case 'reveal': {
      const [ma, mb] = beat.moves ?? ['pounce', 'pounce'];
      return `Round ${beat.round}: ${names.a} picks ${EFF_NAMES[ma]}, ${names.b} picks ${EFF_NAMES[mb]}.`;
    }
    case 'moment':
      return fillNames(MOMENTS[rest] ?? '{x} has a moment!', x, other);
    case 'clash':
      if (rest === 'both-flinch') return 'Both pets flinch!';
      if (rest === 'flinch') return `${x} catches ${other} off guard!`;
      if (rest.startsWith('same-')) return SAME[rest.slice(5) as Move] ?? 'A clash!';
      return fillNames(BEATS[rest] ?? '{w} wins the clash!', x, other);
    case 'score':
      return fillNames(SCORES[rest] ?? '', x, other) || 'On to the next round.';
    case 'finale':
      return rest === 'tie-break' ? `Still tied… luck picks ${x}!` : 'All square! Showoff finale!';
    case 'result':
      return `${x} wins!`;
    default:
      return '…';
  }
}

const BUBBLES: Record<string, string> = {
  fear: 'Eek!',
  'brave-steady': 'Not scared of that.',
  doze: 'Zzz.',
  trip: 'Oops!',
  dramatic: 'This is my moment.',
  brave: 'Here I come!',
  sneaky: 'Hee hee, watch this.',
  proud: 'I will not budge.',
  energetic: "Let's go go go!",
  playful: 'This is fun!',
  grumpy: 'Now I am cross.',
};

/** What a pet says at a beat, before its speech style: moments are its own; the result has a line for each side. */
export function bubbleLines(beat: SparBeat): { side: 'a' | 'b'; line: string }[] {
  if (beat.kind === 'result' && beat.side) {
    const loser = beat.side === 'a' ? 'b' : 'a';
    return [{ side: beat.side, line: 'I did it!' }, { side: loser, line: 'Good match.' }];
  }
  if (beat.kind !== 'moment' || !beat.side) return [];
  const line = BUBBLES[beat.key.slice('moment.'.length)];
  return line ? [{ side: beat.side, line }] : [];
}

/** Why a pet can't spar right now. */
export function refusalText(name: string, reason: SparRefusal | string): string {
  if (reason === 'asleep') return `${name} is asleep`;
  if (reason === 'tired') return tiredHint(name);
  if (reason === 'in-meadow') return `${name} is resting in the Meadow`;
  if (reason === 'away') return `${name} is away exploring`;
  if (reason === 'ran-away') return `${name} ran away`;
  if (reason === 'no-pet') return "That pet isn't here.";
  return "Couldn't spar right now. Try again.";
}

/** A friend's reply to a plan you no longer have locked (or never locked). */
export const WRONG_REPLY = 'This code answers a different plan. Swap new codes to spar.';

/** If the friend may not have your locked code yet: shown under the result of a friend fight. */
export const lockedCodeHint = (friend: string): string => `If ${friend} hasn't scanned yours yet, show them this.`;

/** An entry or trophy code opened from Adopt or Spar. */
export const GAME_NIGHT_CODE = "That's a Game night code. Open Game night to use it.";

/** What went wrong with a friend's code. `newer` means show the Update button too. */
export function friendCodeText(error: FriendCodeError): { text: string; newer: boolean } {
  if (error === 'own-code') return { text: "That's your own spar code.", newer: false };
  if (error === 'not-spar') return { text: "That's a pet code. Open it from Adopt.", newer: false };
  if (error === 'corrupt') return { text: 'This code looks broken.', newer: false };
  if (error === 'game-night') return { text: GAME_NIGHT_CODE, newer: false };
  if (error === 'gift' || error === 'team') return { text: giftOrTeamNotice(error, '').text, newer: false };
  if (error === 'wrong-reply') return { text: WRONG_REPLY, newer: false };
  return { text: 'Update Critter Coop to spar with this pet', newer: true };
}

/** What my pet notices before a round: the opponent's likely move (which may be wrong; see `readText`). */
export function tellText(name: string, move: Move): string {
  if (move === 'pounce') return `${name} crouches low.`;
  if (move === 'guard') return `${name} plants its feet.`;
  return `${name} has a sly look.`;
}

/** How far to trust the tell. */
export function readText(read: 'sharp' | 'fair' | 'shaky'): string {
  return read === 'sharp' ? 'Sharp read' : read === 'fair' ? 'Fair read' : 'Shaky read';
}
