// Copy for wearing a trinket.

export const NO_TRINKETS_TEXT = 'No trinkets yet. Pets find them on trips.';
export const CHOOSE_TRINKET = 'Choose a trinket';
export const CHANGE_TRINKET = 'Change';
export const TAKE_OFF = 'Take it off';
export const TRIP_HINT = 'Changes count from the next trip.';

/** "Wearing: <name>"; a trinket from a later version reads "a trinket", and nothing worn reads "nothing". */
export function wearingText(name: string | null | undefined, wearing: boolean): string {
  return `Wearing: ${name ?? (wearing ? 'a trinket' : 'nothing')}`;
}

export function wornByText(petName: string): string {
  return `Worn by ${petName}`;
}
