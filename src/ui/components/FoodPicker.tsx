import { BASIC_FOOD_ID, FOODS } from '../../data';
import { PixelButton } from './PixelButton';

interface Props {
  inventory: Record<number, number>;
  onPick: (foodId: number) => void;
  onClose: () => void;
}

/** Chow (always available) and the specials in stock, with their counts. */
export function FoodPicker({ inventory, onPick, onClose }: Props) {
  const chow = FOODS.find((f) => f.id === BASIC_FOOD_ID)!;
  const specials = FOODS.filter((f) => !f.basic && (inventory[f.id] ?? 0) > 0);
  return (
    <div class="food-picker panel notch" role="group" aria-label="Choose a food">
      <PixelButton onClick={() => onPick(chow.id)}>{chow.name} ∞</PixelButton>
      {specials.map((f) => (
        <PixelButton key={f.id} onClick={() => onPick(f.id)}>
          {f.name} ×{inventory[f.id]}
        </PixelButton>
      ))}
      {specials.length === 0 && <p class="hint">No treats yet. One arrives each day.</p>}
      <PixelButton variant="plain" onClick={onClose}>
        Close
      </PixelButton>
    </div>
  );
}
