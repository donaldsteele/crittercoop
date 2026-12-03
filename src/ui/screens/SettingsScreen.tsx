import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { renameCoop } from '../../core/coop';
import { COOP_NAME_MAX, sanitizeName, sanitizeTyping } from '../../core/names';
import type { CoopState } from '../../core/types';
import { installPrompt, isIosSafari, isStandalone } from '../../platform/install';
import { backupFileName, exportBackup, parseBackup } from '../../store/backup';
import type { SaveFile } from '../../store/save';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { SoundToggle } from '../components/SoundToggle';
import { currentSave, now, replaceCoop, runOp, storage } from '../state';

declare const __APP_VERSION__: string;

const STORAGE_TEXT = {
  ok: 'Saved in this browser',
  unavailable: "Can't save in this browser",
  newer: 'Saved by a newer version',
} as const;

function CoopName({ name }: { name: string }) {
  const [draft, setDraft] = useState(name);
  const clean = sanitizeName(draft, COOP_NAME_MAX);
  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (!clean || clean === name) return;
    const r = await runOp((c) => renameCoop(c, clean));
    sfx.play(r.ok ? 'tap' : 'error');
  };
  return (
    <form class="rename" onSubmit={(e) => void submit(e)}>
      <input
        class="pixel-input notch"
        aria-label="Coop name"
        value={draft}
        maxLength={COOP_NAME_MAX}
        autocomplete="off"
        onInput={(e) => {
          const el = e.currentTarget;
          const next = sanitizeTyping(el.value, COOP_NAME_MAX);
          if (el.value !== next) el.value = next;
          setDraft(next);
        }}
      />
      <PixelButton type="submit" disabled={!clean}>
        Save name
      </PixelButton>
    </form>
  );
}

function download(save: SaveFile, at: number): void {
  const url = URL.createObjectURL(new Blob([exportBackup(save)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFileName(at);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stamp = (at: number) => (c: CoopState) => ({ ok: true as const, coop: { ...c, settings: { ...c.settings, lastBackupAt: at } } });

function Backup({ c }: { c: CoopState }) {
  const [message, setMessage] = useState<string | null>(null);
  /** Stamp lastBackupAt first, so the exported file carries it. */
  const stampedSave = async (): Promise<SaveFile | null> => {
    await runOp(stamp(now()));
    return currentSave();
  };
  const back = async (): Promise<void> => {
    const save = await stampedSave();
    if (!save) return;
    try {
      download(save, now());
    } catch {
      sfx.play('error');
      setMessage("Couldn't make the backup file. Try Copy backup text instead.");
      return;
    }
    sfx.play('tap');
    setMessage('Backup downloaded.');
  };
  const copy = async (): Promise<void> => {
    const save = await stampedSave();
    if (!save) return;
    try {
      await navigator.clipboard.writeText(exportBackup(save));
    } catch {
      sfx.play('error');
      setMessage("Couldn't copy. Try Back up instead.");
      return;
    }
    sfx.play('tap');
    setMessage('Backup text copied.');
  };
  const last = c.settings.lastBackupAt;
  return (
    <section class="panel notch stack">
      <h3>Back up</h3>
      <p class="hint">{last ? `Last backup: ${new Date(last).toLocaleDateString()}` : 'No backup yet.'}</p>
      <div class="actions two">
        <PixelButton onClick={() => void back()}>Back up</PixelButton>
        <PixelButton variant="plain" onClick={() => void copy()}>
          Copy backup text
        </PixelButton>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

function Restore() {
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
    const r = await replaceCoop(pending.coop);
    setPending(null);
    if (r.ok) {
      sfx.play('tap');
      setText('');
      setMessage(r.saved ? 'Backup restored.' : "Restored for now, but this device can't save. Back up again soon.");
    } else {
      sfx.play('error');
      setMessage("Couldn't restore that backup. Your coop is unchanged.");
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

function Install() {
  const prompt = installPrompt.value;
  const ios = isIosSafari() && !isStandalone();
  if (!prompt && !ios) return null;
  return (
    <section class="panel notch stack">
      <h3>Install</h3>
      {prompt && (
        <PixelButton
          onClick={() => {
            void prompt.prompt().catch(() => {});
            installPrompt.value = null;
          }}
        >
          Install
        </PixelButton>
      )}
      {ios && <p>Tap Share → Add to Home Screen</p>}
    </section>
  );
}

export function SettingsScreen({ c }: { c: CoopState }) {
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Settings</h2>
      </header>
      <section class="panel notch stack">
        <h3>Coop</h3>
        <CoopName key={c.coopName} name={c.coopName} />
        <SoundToggle muted={c.settings.muted} />
      </section>
      <Backup c={c} />
      <Restore />
      <Install />
      <p class="hint">
        {STORAGE_TEXT[storage.value]} · Version {__APP_VERSION__}
      </p>
      <NavBar current="settings" />
    </main>
  );
}
