export interface BondLineDef { id: number; key: string; text: string }

/** Small moments a pet shares with a keeper it is bonded to. Append-only: ids and keys are never changed or reused. */
export const BOND_LINES: readonly BondLineDef[] = [
  { id: 1, key: 'near1', text: '{name} sat close beside you and stayed there a while.' },
  { id: 2, key: 'near2', text: '{name} leaned against you and gave a happy little sigh.' },
  { id: 3, key: 'near3', text: '{name} curled up near you, warm and content.' },
  { id: 4, key: 'looked1', text: '{name} looked back at you and held your gaze.' },
  { id: 5, key: 'looked2', text: '{name} glanced over, as if checking you were still there.' },
  { id: 6, key: 'looked3', text: '{name} turned around on the way to the {place} to see you wave.' },
  { id: 7, key: 'brought1', text: '{name} brought you something small from the {place}.' },
  { id: 8, key: 'brought2', text: '{name} dropped a shiny find at your feet and looked proud.' },
];
