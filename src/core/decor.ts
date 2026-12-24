import { DECOR, YARD_SLOTS, getDecor, isStarterDecor } from '../data/decor';
import type { DecorDef, DecorPlacement } from '../data/decor';
import type { CoopState } from './types';

/** Copies of a piece the coop owns (v0.18.0): the starter's implicit one plus those found. Unknown ids own 0. */
export function decorOwned(coop: CoopState, id: number): number {
  const def = getDecor(id);
  if (!def) return 0;
  return (isStarterDecor(def) ? 1 : 0) + (coop.decor?.[id] ?? 0);
}

/**
 * The yard as drawn: spots 0 to 9 in order, keeping a known piece that fits its spot while fewer copies of it are
 * placed so far than are owned (first spots win). A damaged save's over-count is trimmed here, not in migrate.
 */
export function yardPlacements(coop: CoopState): DecorPlacement[] {
  const yard = coop.yard;
  if (!yard) return [];
  const used = new Map<number, number>();
  const out: DecorPlacement[] = [];
  for (let slot = 0; slot < YARD_SLOTS.length; slot++) {
    const id = yard[slot];
    if (id === undefined) continue;
    const def = getDecor(id);
    if (!def || def.spot !== YARD_SLOTS[slot]) continue;
    const n = used.get(id) ?? 0;
    if (n >= decorOwned(coop, id)) continue;
    used.set(id, n + 1);
    out.push({ slot, decorId: id });
  }
  return out;
}

/** Copies of a piece standing in the yard. */
export function decorPlaced(coop: CoopState, id: number): number {
  return yardPlacements(coop).filter((p) => p.decorId === id).length;
}

/** Found copies of a piece that are not in the yard: what a gift may give. A starter's own copy never counts. */
export function decorSpare(coop: CoopState, id: number): number {
  return Math.max(0, Math.min(coop.decor?.[id] ?? 0, decorOwned(coop, id) - decorPlaced(coop, id)));
}

/** Add `n` found copies of a piece. Anything but a positive whole `n` adds nothing and returns `coop` itself. */
export function addDecor(coop: CoopState, id: number, n: number): CoopState {
  if (!Number.isSafeInteger(n) || n < 1) return coop;
  return { ...coop, decor: { ...coop.decor, [id]: (coop.decor?.[id] ?? 0) + n } };
}

/** Every owned piece in DECOR order, with how many copies are not yet in the yard. */
export function ownedDecor(coop: CoopState): { def: DecorDef; owned: number; left: number }[] {
  const placed = yardPlacements(coop);
  return DECOR.flatMap((def) => {
    const owned = decorOwned(coop, def.id);
    if (owned <= 0) return [];
    return [{ def, owned, left: owned - placed.filter((p) => p.decorId === def.id).length }];
  });
}
