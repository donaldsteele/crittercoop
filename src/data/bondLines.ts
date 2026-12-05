export interface BondLineDef { id: number; key: string; text: string }

/** Small moments on a trip that show a pet thinking of the keeper it is bonded to, used as expedition asides. Append-only: ids and keys are never changed or reused. */
export const BOND_LINES: readonly BondLineDef[] = [
  { id: 1, key: 'near1', text: '{name} kept to the path you pointed out and never strayed far.' },
  { id: 2, key: 'near2', text: '{name} hummed a little tune about home while crossing the {place}.' },
  { id: 3, key: 'near3', text: '{name} stopped for a rest in the {place} and thought of the coop.' },
  { id: 4, key: 'looked1', text: '{name} looked back, as if checking you were still there.' },
  { id: 5, key: 'looked2', text: '{name} glanced back toward home and gave a happy little wave.' },
  { id: 6, key: 'looked3', text: '{name} turned around on the way into the {place} to see you wave.' },
  { id: 7, key: 'brought1', text: '{name} spotted something shiny in the {place} and thought of you.' },
  { id: 8, key: 'brought2', text: '{name} saved the best view in the {place} to tell you about later.' },
];
