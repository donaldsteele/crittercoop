import { treatGain } from '../../core/kitchen';
import type { PetEntry } from '../../core/types';
import { BASIC_FOOD_ID, DISHES, FOODS } from '../../data';
import { PixelButton } from './PixelButton';

interface Props {
  inventory: Record<number, number>;
  /** Cooked treats on hand: dish id → count. */
  treats: Record<number, number>;
  entry: PetEntry;
  now: number;
  /** A sleeping pet can only be woken with a treat, so Chow and the specials are off. */
  asleep?: boolean;
  onPick: (foodId: number) => void;
  onTreat: (dishId: number) => void;
  onClose: () => void;
}

/** Chow (always available), the specials in stock, and the cooked treats, each with its count. */
export function FoodPicker({ inventory, treats, entry, now, asleep = false, onPick, onTreat, onClose }: Props) {
  const chow = FOODS.find((f) => f.id === BASIC_FOOD_ID)!;
  const specials = FOODS.filter((f) => !f.basic && (inventory[f.id] ?? 0) > 0);
  const cooked = DISHES.filter((d) => (treats[d.id] ?? 0) > 0);
  const name = entry.pet.name;
  return (
    <div class="food-picker panel notch" role="group" aria-label="Choose a food">
      <PixelButton disabled={asleep} onClick={() => onPick(chow.id)}>{chow.name} ∞</PixelButton>
      {specials.map((f) => (
        <PixelButton key={f.id} disabled={asleep} onClick={() => onPick(f.id)}>
          {f.name} ×{inventory[f.id]}
        </PixelButton>
      ))}
      {cooked.length > 0 && <h3 class="hint">Treats</h3>}
      {cooked.map((d) => {
        const r = treatGain(entry, d.id, now);
        const label =
          'gain' in r
            ? `${d.name} ×${treats[d.id]} · +${r.gain} Energy`
            : r.refusal === 'yuck'
              ? `${name} won't eat this`
              : `${name} isn't tired`;
        return (
          <PixelButton key={d.id} disabled={!('gain' in r)} aria-label={'gain' in r ? undefined : `${d.name} ×${treats[d.id]}: ${label}`} onClick={() => onTreat(d.id)}>
            {label}
          </PixelButton>
        );
      })}
      {specials.length === 0 && cooked.length === 0 && <p class="hint">No treats yet. Cook some in the Kitchen.</p>}
      <PixelButton variant="plain" onClick={onClose}>
        Close
      </PixelButton>
    </div>
  );
}
