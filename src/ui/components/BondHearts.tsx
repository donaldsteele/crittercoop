import { bondStep, BOND_UNLOCKS } from "../../core/bond";
import { BOND_STEP_NAMES, BOND_STEP_ORDER, unlockLabel } from "../bondText";

/** Four hearts filled by the pet's Bond step, with the step name beside them. The hearts are decoration; the label says it all. */
export function BondHearts({ value }: { value: number }) {
  const step = bondStep(value);
  const on = BOND_STEP_ORDER.indexOf(step) + 1;
  const name = BOND_STEP_NAMES[step];
  return (
    <>
      <div class="bond-row">
        <span aria-hidden="true">Bond</span>
        <span
          class="hearts"
          role="img"
          aria-label={`Bond: ${name}, ${Math.round(value)} of 100`}
        >
          {BOND_STEP_ORDER.map((s, i) => (
            <i key={s} aria-hidden="true" class={i < on ? "on" : undefined}>
              ♥
            </i>
          ))}
        </span>
        <span class="bond-step" aria-hidden="true">
          {name}
        </span>
      </div>
      <ul class="bond-unlocks">
        {BOND_UNLOCKS.map((u) => (
          <li key={u.step}>
            <b>{unlockLabel(u.step, value)}</b> {u.text}
          </li>
        ))}
      </ul>
    </>
  );
}
