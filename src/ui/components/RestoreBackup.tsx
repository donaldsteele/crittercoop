import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { restoredCoop } from '../../core/coop';
import { parseBackup } from '../../store/backup';
import type { SaveFile } from '../../store/save';
import { replaceCoop } from '../state';
import { PixelButton } from './PixelButton';

/** Restore a coop from a backup file or pasted text, after a confirmation. `onRestored` runs after a successful restore (the Move screen uses it to leave). */
export function RestoreBackup({ onRestored }: { onRestored?: (saved: boolean) => void } = {}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState<SaveFile | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const check = (raw: string): void => {
    setPending(null);
    const r = parseBackup(raw);
    if (r.ok) {
      setMessage(null);
      setPending(r.save);
      return;
    }
    sfx.play('error');
    setMessage(r.error === 'newer' ? 'This backup is from a newer Critter Coop' : "That isn't a Critter Coop backup");
  };
  const onFile = async (e: Event): Promise<void> => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    let raw = '';
    try {
      raw = await file.text();
    } catch {
      /* unreadable: treated as not a backup */
    }
    input.value = '';
    setText(raw);
    check(raw);
  };
  const confirm = async (): Promise<void> => {
    if (!pending) return;
    const r = await replaceCoop(restoredCoop(pending.coop));
    setPending(null);
    if (r.ok) {
      sfx.play('tap');
      setText('');
      onRestored?.(r.saved);
      setMessage(r.saved ? 'Backup restored.' : "Restored for now, but this device can't save. Back up again soon.");
    } else {
      sfx.play('error');
      setMessage(
        r.error === 'outdated'
          ? 'Updated in another tab. Reload, then restore.'
          : "Couldn't restore that backup. Your coop is unchanged.",
      );
    }
  };
  return (
    <section class="panel notch stack">
      <h3>Restore</h3>
      <label class="field">
        Backup file
        <span class="pixel-btn notch plain file-btn">Choose backup file</span>
        <input class="file-input" type="file" accept=".json,application/json" onChange={(e) => void onFile(e)} />
      </label>
      <label class="field">
        Backup text
        <textarea
          class="pixel-input notch"
          rows={3}
          value={text}
          onInput={(e) => {
            setText(e.currentTarget.value);
            setPending(null);
            setMessage(null);
          }}
        />
      </label>
      <PixelButton variant="plain" disabled={text.trim() === ''} onClick={() => check(text)}>
        Restore from text
      </PixelButton>
      {pending && (
        <div class="confirm stack" role="alertdialog" aria-label="Confirm restore">
          <p>This replaces your current coop. Continue?</p>
          <div class="actions two">
            <PixelButton onClick={() => void confirm()}>Continue</PixelButton>
            <PixelButton variant="plain" onClick={() => setPending(null)}>
              Cancel
            </PixelButton>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
