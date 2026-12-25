import { useId, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { decorOwned, ownedDecor, yardPlacements } from '../../core/decor';
import { placeDecor } from '../../core/decorOps';
import type { CoopState, OpResult } from '../../core/types';
import { DECOR, YARD_SLOTS, getDecor } from '../../data';
import type { DecorSpot } from '../../data';
import { DECOR_ICON, decorIconDensity, drawDecor } from '../../render/decorArt';
import { NONE_FITS, REMOVE, STILL_TO_FIND, leftText, pickHead, refusalText, sourceText } from '../decorText';
import { now, runOp } from '../state';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';

/**
 * A piece's picture, 12 blocks square, drawn smooth at screen sharpness (24 CSS px backed at the soft density, so it is
 * never upscaled); decorative, as the text beside it names the piece.
 */
export function DecorIcon({ id }: { id: number }) {
  const density = decorIconDensity();
  return (
    <PixelCanvas width={DECOR_ICON} height={DECOR_ICON} density={density} smooth label="" class="decor-icon" draw={(ctx) => drawDecor(ctx, id, 0, 0, 1, DECOR_ICON, density)} />
  );
}

/** The pieces the coop has yet to find, each with where it comes from. Nothing when every piece is owned. */
export function StillToFind({ c }: { c: CoopState }) {
  const headId = useId();
  const toFind = DECOR.filter((d) => decorOwned(c, d.id) === 0);
  if (toFind.length === 0) return null;
  return (
    <section class="stack">
      <h4 id={headId}>{STILL_TO_FIND}</h4>
      <ul class="decor-find" aria-labelledby={headId}>
        {toFind.map((d) => (
          <li key={d.id}>
            <strong>{d.name}</strong>
            <span class="hint">{sourceText(d)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One yard spot's decorating (v0.18.0's Decorate screen, per spot): the pieces that fit it (each with how many are left,
 * pressed when it stands here, off when none are left), Take it away while a piece is here, why the last placement was
 * refused, and the pieces still to find. Every change is one `placeDecor`; it is free and touches no pet. Keyed by slot
 * where the slot can change, so a refusal never carries over to another spot.
 */
export function DecorSpotPicker({ c, slot }: { c: CoopState; slot: number }) {
  const headId = useId();
  /** Why the last placement was refused; cleared by the next thing that works. */
  const [note, setNote] = useState('');
  const current = yardPlacements(c).find((p) => p.slot === slot)?.decorId;
  const fits = ownedDecor(c).filter((o) => o.def.spot === YARD_SLOTS[slot]);

  const run = async (op: (cur: CoopState) => OpResult, spot?: DecorSpot): Promise<void> => {
    sfx.play('tap');
    const r = await runOp(op);
    if (r.ok) {
      setNote('');
      return;
    }
    sfx.play('error');
    setNote(refusalText(r.error, spot));
  };
  const put = (id: number | null): void => {
    void run((cur) => placeDecor(cur, slot, id, now()), id === null ? undefined : getDecor(id)?.spot);
  };

  return (
    <>
      <section class="stack" aria-labelledby={headId}>
        <h4 id={headId}>{pickHead(slot)}</h4>
        {fits.length > 0 ? (
          <div class="decor-pick" role="group" aria-label={pickHead(slot)}>
            {fits.map(({ def, left }) => (
              <PixelButton
                key={def.id}
                variant="plain"
                aria-pressed={current === def.id}
                disabled={left === 0 && current !== def.id}
                onClick={() => put(def.id)}
              >
                <DecorIcon id={def.id} />
                {leftText(def.name, left)}
              </PixelButton>
            ))}
          </div>
        ) : (
          <p class="hint">{NONE_FITS}</p>
        )}
        <p role="status" class="hint">{note}</p>
        {current !== undefined && (
          <PixelButton variant="plain" onClick={() => put(null)}>
            {REMOVE}
          </PixelButton>
        )}
      </section>
      <StillToFind c={c} />
    </>
  );
}
