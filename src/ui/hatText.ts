// Copy for choosing a hat.

export const CHOOSE_HAT = 'Choose a hat';
export const CHANGE_HAT = 'Change hat';
export const MORE_HATS = 'Earn titles and finish festivals for more hats.';
export const HATS_STAY_HOME = 'Hats stay at home.';

/** "Hat: <name>"; a hat from a later version reads "a hat", and nothing worn reads "none". */
export function hatLineText(name: string | undefined, wearing: boolean): string {
  return `Hat: ${name ?? (wearing ? 'a hat' : 'none')}`;
}

/** Why a hat change failed, in plain words. */
export function hatFailText(error: string | undefined): string {
  if (error === 'away') return 'Hats wait until the trip is over.';
  if (error === 'no-hat') return "You don't have that hat yet.";
  return "That didn't work. Try again.";
}
