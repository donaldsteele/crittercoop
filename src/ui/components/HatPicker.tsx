import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { ownedHats, wearHat } from '../../core/hatOps';
import type { CoopState, PetEntry } from '../../core/types';
import { getHat } from '../../data/hats';
import { drawHatIcon } from '../../render/hats';
import { CHANGE_HAT, CHOOSE_HAT, MORE_HATS, hatFailText, hatLineText } from '../hatText';
import { runOp } from '../state';
import { TAKE_OFF } from '../trinketText';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';

interface PickerProps {
  c: CoopState;
  entry: PetEntry;
  onPick: (hatId: number | null) => void;
  onClose: () => void;
  message?: string;
}

/** The hats the coop owns, each with its picture; the one worn is pressed. */
export function HatPicker({ c, entry, onPick, onClose, message = '' }: PickerProps) {
  const worn = entry.life.hat;
  return (
    <div class="food-picker hat-picker panel notch" role="group" aria-label="Choose a hat">
      {ownedHats(c).map((h) => (
        <PixelButton key={h.id} aria-pressed={worn === h.id} onClick={() => onPick(h.id)}>
          <span class="hat-choice">
            <PixelCanvas soft width={12} height={12} label="" class="hat-icon" draw={(ctx) => drawHatIcon(ctx, h.id, 0, 0, 1)} />
            {h.name}
          </span>
        </PixelButton>
      ))}
      {worn !== undefined && <PixelButton onClick={() => onPick(null)}>{TAKE_OFF}</PixelButton>}
      <PixelButton variant="plain" onClick={onClose}>
        Close
      </PixelButton>
      <p class="hint">{MORE_HATS}</p>
      <p class={message ? 'hint' : 'visually-hidden'} role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}

/** The Hat row on the Pet screen. */
export function HatRow({ c, entry }: { c: CoopState; entry: PetEntry }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const row = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const id = entry.pet.id;
  const worn = entry.life.hat;
  // Focus goes back to the opening button once the picker closes.
  useEffect(() => {
    if (wasOpen.current && !open) row.current?.querySelector<HTMLButtonElement>('.hat-toggle')?.focus();
    wasOpen.current = open;
  }, [open]);
  const def = worn === undefined ? undefined : getHat(worn);
  const close = (): void => {
    setMessage('');
    setOpen(false);
  };
  const pick = async (hatId: number | null): Promise<void> => {
    setMessage('');
    const r = await runOp((s, env) => wearHat(s, id, hatId, env));
    if (!r.ok) {
      sfx.play('error');
      setMessage(hatFailText(r.error));
      return;
    }
    sfx.play('tap');
    setOpen(false);
  };
  return (
    <div class="wearing-row hat-row" ref={row} onKeyDown={(e) => e.key === 'Escape' && open && close()}>
      <p class="wearing-line">{hatLineText(def?.name, worn !== undefined)}</p>
      <PixelButton
        variant="plain"
        class="hat-toggle"
        aria-expanded={open}
        onClick={() => {
          sfx.play('tap');
          setMessage('');
          setOpen(!open);
        }}
      >
        {worn === undefined ? CHOOSE_HAT : CHANGE_HAT}
      </PixelButton>
      {open && <HatPicker c={c} entry={entry} onPick={(h) => void pick(h)} message={message} onClose={close} />}
    </div>
  );
}
