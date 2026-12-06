import type { DecodeError, Placing } from '../core/sharecode';
import type { AddRefusal } from '../core/tournament';
import { MAX_ENTRANTS } from '../core/tournament';
import type { GameNightRecord } from '../core/types';

// Copy for Game night: joining, hosting, matches, the champion and trophies.

export const CHAMPION_OF_GAME_NIGHT = 'Champion of Game night';
export const SHOW_THE_HOST = 'Show this to the host';
export const SCAN_WITH_YOUR_PHONE = 'Everyone, scan this with your own phone';
export const SCAN_IN_APP = 'Open Game night, then Scan a trophy.';
export const NONE_PLAYED = 'None of your pets played in this Game night.';
export const ALREADY_RECORDED = 'Already recorded';
export const JOIN_LINK = 'This is a Game night entry. Show it to the host to scan.';
export const STALE_TOURNAMENT = 'This tournament is more than a day old. Resume or start over?';
export const NOT_A_LINK = "That doesn't look like a Critter Coop link.";
export const CANT_RECORD = "Couldn't record this trophy. Try again.";
export const CANT_ENTER = "Couldn't make an entry for this pet. Try again.";

export const DUPLICATE_ENTRANT = 'That pet is already in.';
export const BRACKET_FULL = `The bracket is full (${MAX_ENTRANTS} pets).`;
export const NOT_AN_ENTRY = "That's not a Game night entry. Ask your friend to tap Join game night.";
export const SPAR_NOT_ENTRY = "That's a spar code. Ask your friend to tap Join game night.";
export const NOT_A_TROPHY = "That's not a trophy code. Ask the host to show the trophy.";
export const ENTRY_NOT_TROPHY = "That's a Game night entry, not a trophy. Show it to the host to scan.";
const BROKEN = 'This code looks broken.';
const NEWER = 'Update Critter Coop to use this code';

export type GameNightMessage = { text: string; newer?: boolean };

/** The words for a placing: 1 champion, 2 runner-up, 3 semi-final, 4 quarter-final. */
export const PLACE_NAMES: Record<Placing, string> = { 1: 'champion', 2: 'runner-up', 3: 'semi-final', 4: 'quarter-final' };

/** What a trophy says about one of your pets. */
export function trophyLine(name: string, place: Placing, size: number): string {
  if (place === 1) return `${name} was Champion of Game night (${size} pets)!`;
  return `${name} made the ${PLACE_NAMES[place]} at Game night (${size} pets).`;
}

/** The pet page line for a pet that has played Game night. */
export function gameNightPetLine(r: GameNightRecord): string {
  if (r.trophies > 0) return `Game night champion ×${r.trophies}`;
  return `Played Game night ×${r.played} · best: ${PLACE_NAMES[r.best as Placing] ?? PLACE_NAMES[4]}`;
}

/** Why a code could not join the bracket. */
export function addRefusalText(reason: AddRefusal | 'not-entry' | DecodeError): GameNightMessage {
  if (reason === 'duplicate') return { text: DUPLICATE_ENTRANT };
  if (reason === 'full') return { text: BRACKET_FULL };
  if (reason === 'corrupt') return { text: BROKEN };
  // A pet this version doesn't know needs a newer version too, as in friendCodeText.
  if (reason === 'newer-version' || reason === 'unknown-content') return { text: NEWER, newer: true };
  if (reason === 'started') return { text: "The bracket has started. New pets can't join now." };
  return { text: NOT_AN_ENTRY };
}

/** Why a scanned or opened code is not a trophy to record. */
export function trophyCodeText(error: DecodeError | 'not-game-night' | 'entry'): GameNightMessage {
  if (error === 'entry') return { text: ENTRY_NOT_TROPHY };
  if (error === 'corrupt') return { text: BROKEN };
  if (error === 'newer-version') return { text: NEWER, newer: true };
  return { text: NOT_A_TROPHY };
}

/** Before each pick in a match. */
export const pickPrompt = (picker: string, other: string): string => `${picker}'s player, pick a move. ${other}'s player, look away.`;
/** The cover screen between picks. */
export const passText = (name: string): string => `Pass the phone to ${name}'s player`;
export const imPlayerText = (name: string): string => `I'm ${name}'s player`;
export const winsText = (name: string): string => `${name} wins!`;
export const vsText = (a: string, b: string): string => `${a} vs ${b}`;

/** Names for two players; two pets with the same name are told apart by their coop. */
export function sideNames(a: { name: string; coopName: string }, b: { name: string; coopName: string }): [string, string] {
  if (a.name.toLowerCase() !== b.name.toLowerCase()) return [a.name, b.name];
  return [`${a.name} (${a.coopName})`, `${b.name} (${b.coopName})`];
}
