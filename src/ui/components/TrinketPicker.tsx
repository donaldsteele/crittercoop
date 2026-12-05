import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { canWear, wearTrinket, wornBy } from '../../core/trinketOps';
import type { CoopState, PetEntry } from '../../core/types';
import { TRINKETS, getTrinketPerk } from '../../data';
import { runOp } from '../state';
import { CHANGE_TRINKET, CHOOSE_TRINKET, NO_TRINKETS_TEXT, TAKE_OFF, TRIP_HINT, wearFailText, wearingText, wornByText } from '../trinketText';
import { PixelButton } from './PixelButton';

interface PickerProps {
  c: CoopState;
  entry: PetEntry;
  onPick: (trinketId: number | null) => void;
  onClose: () => void;
  message?: string;
}

/** The trinkets the coop has found, each with its perk; one worn by other pets throughout is marked unavailable and says who has it. */
export function TrinketPicker({ c, entry, onPick, onClose, message = '' }: PickerProps) {
  const id = entry.pet.id;
  const worn = entry.life.wearing;
  const found = TRINKETS.filter((t) => (c.trinkets?.[t.id] ?? 0) > 0);
  return (
    <div class="food-picker trinket-picker panel notch" role="group" aria-label="Choose a trinket">
      {found.map((t) => {
        const perk = getTrinketPerk(t.id);
        const mine = worn === t.id;
        const busy = !mine && !canWear(c, id, t.id).ok;
        const holder = busy ? wornBy(c, t.id).find((e) => e.pet.id !== id) : undefined;
        return (
          <PixelButton key={t.id} class={busy ? 'is-disabled' : undefined} aria-disabled={busy ? 'true' : undefined} aria-pressed={mine} onClick={() => !busy && onPick(t.id)}>
            {t.name}
            {perk && <span class="trinket-perk"> · {perk.text}</span>}
            {holder && <span class="trinket-perk"> · {wornByText(holder.pet.name)}</span>}
          </PixelButton>
        );
      })}
      {worn !== undefined && <PixelButton onClick={() => onPick(null)}>{TAKE_OFF}</PixelButton>}
      <PixelButton variant="plain" onClick={onClose}>
        Close
      </PixelButton>
      <p class={message ? 'hint' : 'visually-hidden'} role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}

/** The Wearing row on the Pet screen. `away` adds the hint that changes count from the next trip. */
export function WearingRow({ c, entry, away = false }: { c: CoopState; entry: PetEntry; away?: boolean }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const row = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const id = entry.pet.id;
  const worn = entry.life.wearing;
  // Focus goes back to the opening button once the picker closes.
  useEffect(() => {
    if (wasOpen.current && !open) row.current?.querySelector<HTMLButtonElement>('.wearing-toggle')?.focus();
    wasOpen.current = open;
  }, [open]);
  const hasFound = Object.values(c.trinkets ?? {}).some((n) => n > 0);
  if (worn === undefined && !hasFound) return <p class="hint">{NO_TRINKETS_TEXT}</p>;
  const def = worn === undefined ? undefined : TRINKETS.find((t) => t.id === worn);
  const perk = worn === undefined ? undefined : getTrinketPerk(worn);
  const pick = async (trinketId: number | null): Promise<void> => {
    setMessage('');
    const r = await runOp((s, env) => wearTrinket(s, id, trinketId, env));
    if (!r.ok) {
      sfx.play('error');
      setMessage(wearFailText(r.error));
      return;
    }
    sfx.play('tap');
    setOpen(false);
  };
  return (
    <div class="wearing-row" ref={row} onKeyDown={(e) => e.key === 'Escape' && open && (setMessage(''), setOpen(false))}>
      <p class="wearing-line">
        {wearingText(def?.name, worn !== undefined)}
        {perk && <span class="hint"> {perk.text}</span>}
      </p>
      <PixelButton
        variant="plain"
        class="wearing-toggle"
        aria-expanded={open}
        onClick={() => {
          sfx.play('tap');
          setMessage('');
          setOpen(!open);
        }}
      >
        {worn === undefined ? CHOOSE_TRINKET : CHANGE_TRINKET}
      </PixelButton>
      {open && <TrinketPicker c={c} entry={entry} onPick={(t) => void pick(t)} message={message} onClose={() => { setMessage(''); setOpen(false); }} />}
      {away && <p class="hint">{TRIP_HINT}</p>}
    </div>
  );
}
