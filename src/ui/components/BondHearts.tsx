import { BOND_UNLOCKS, bondStep } from '../../core/bond';
import { drawGameSprite } from '../../render/gameArt';
import { BOND_STEP_NAMES, BOND_STEP_ORDER, unlockLabel } from '../bondText';

/** The hearts as pictures (data URLs), each drawn once and kept: full and empty, at each size in device px drawn. */
const pictures = new Map<string, string>();

/**
 * The soft heart for a step reached, the empty heart (a ring, so the two differ by shape as well as colour) for one to
 * come, as Hop draws its hearts: drawn once on a canvas that is never shown, big enough for the largest text at the
 * screen's density, and kept as a picture (one per size, so a window moved to a screen of another density gets its own).
 * A picture rather than a canvas on the page, because the game font has no ♥ and the pet card's one canvas is its pet.
 * '' where nothing can be drawn (no 2D context), and then not kept.
 */
export function heartPicture(on: boolean): string {
  const px = Math.max(32, Math.min(96, Math.ceil(24 * (globalThis.devicePixelRatio || 1))));
  const key = `${on ? 'full' : 'empty'}@${px}`;
  const kept = pictures.get(key);
  if (kept !== undefined) return kept;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  let url = '';
  try {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawGameSprite(ctx, on ? 'heart' : 'heartEmpty', 0, 0, px / 16);
      url = canvas.toDataURL('image/png');
    }
  } catch {
    url = '';
  }
  if (typeof url !== 'string' || !url.startsWith('data:image/')) return '';
  pictures.set(key, url);
  return url;
}

/** Four hearts filled by the pet's Bond step, with the step name beside them. The hearts are decoration; the label says it all. */
export function BondHearts({ value }: { value: number }) {
  const step = bondStep(value);
  const on = BOND_STEP_ORDER.indexOf(step) + 1;
  const name = BOND_STEP_NAMES[step];
  return (
    <>
    <div class="bond-row">
      <span aria-hidden="true">Bond</span>
      <span class="hearts" role="img" aria-label={`Bond: ${name}, ${Math.round(value)} of 100`}>
        {BOND_STEP_ORDER.map((s, i) => (
          <i key={s} aria-hidden="true" class={i < on ? 'on' : undefined}>
            <img src={heartPicture(i < on) || undefined} alt="" draggable={false} />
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
