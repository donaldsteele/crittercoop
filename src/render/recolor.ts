import { PALETTE, ROLE_ORDER } from '../data';
import type { FormDef } from '../data';

/** Index 0 is transparent (null); then ROLE_ORDER mapped through the form's palette colours. */
export function colorsFor(form: FormDef): (string | null)[] {
  return [null, ...ROLE_ORDER.map((role) => PALETTE[form.colors[role]]!)];
}
