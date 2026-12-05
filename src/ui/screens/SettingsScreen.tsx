import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { renameCoop, restoredCoop } from '../../core/coop';
import { sitterOn, startSitter } from '../../core/sitter';
import { COOP_NAME_MAX, sanitizeName, sanitizeTyping } from '../../core/names';
import type { CoopState } from '../../core/types';
import { InstallCard } from '../components/InstallCard';
import { offlineReady } from '../../platform/offline';
import { backupFileName, exportBackup, parseBackup } from '../../store/backup';
import type { SaveFile } from '../../store/save';
import { downloadFile } from '../download';
import { NavBar } from '../components/NavBar';
import { diagnosticsReport, plainCorners, setPlainCorners } from '../../platform/diagnostics';
import { PixelButton } from '../components/PixelButton';
import { SoundToggle } from '../components/SoundToggle';
import { navigate } from '../router';
import { currentSave, now, replaceCoop, runOp, storage } from '../state';

declare const __APP_VERSION__: string;

const STORAGE_TEXT = {
  ok: 'Saved in this browser',
  unavailable: "Can't save in this browser",
  corrupt: "Your saved coop couldn't be read",
  newer: 'Saved by a newer version',
  outdated: 'Updated in another tab: reload to keep playing',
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


const stamp = (at: number) => (c: CoopState) => ({ ok: true as const, coop: { ...c, settings: { ...c.settings, lastBackupAt: at } } });

function Backup({ c }: { c: CoopState }) {
  const [message, setMessage] = useState<string | null>(null);
  /** The save to export, already carrying the new lastBackupAt; the coop itself is stamped only once it worked. */
  const stampedSave = (at: number): SaveFile | null => {
    const save = currentSave();
    return save && { ...save, coop: stamp(at)(save.coop).coop };
  };
  const back = async (): Promise<void> => {
    const at = now();
    const save = stampedSave(at);
    if (!save) return;
    try {
      downloadFile(exportBackup(save), backupFileName(at));
    } catch {
      sfx.play('error');
      setMessage("Couldn't make the backup file. Try Copy backup text instead.");
      return;
    }
    await runOp(stamp(at));
    sfx.play('tap');
    setMessage('Backup downloaded.');
  };
  const copy = async (): Promise<void> => {
    const at = now();
    const save = stampedSave(at);
    if (!save) return;
    try {
      await navigator.clipboard.writeText(exportBackup(save));
    } catch {
      sfx.play('error');
      setMessage("Couldn't copy. Try Back up instead.");
      return;
    }
    await runOp(stamp(at));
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
    const r = await replaceCoop(restoredCoop(pending.coop));
    setPending(null);
    if (r.ok) {
      sfx.play('tap');
      setText('');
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

function MovePhone() {
  return (
    <section class="panel notch stack">
      <h3>Move to a new phone</h3>
      <p class="hint">Show your coop to the other phone's camera. No internet or file needed. Your pets stay here too.</p>
      <div class="actions two">
        <PixelButton onClick={() => navigate('#/move/send')}>Move to a new phone</PixelButton>
        <PixelButton variant="plain" onClick={() => navigate('#/move/receive')}>
          Move a coop here
        </PixelButton>
      </div>
    </section>
  );
}

/** Turn the pet sitter on, after a confirm; while it is on, the section only says so (the sitter screen has the way back). */
function GoingAway({ c }: { c: CoopState }) {
  const [asking, setAsking] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) dialog.current?.querySelector<HTMLButtonElement>('button.plain')?.focus();
  }, [asking]);
  const leave = async (): Promise<void> => {
    const r = await runOp(startSitter);
    setAsking(false);
    sfx.play(r.ok ? 'tap' : 'error');
  };
  return (
    <section class="panel notch stack">
      <h3>Going away?</h3>
      <p class="hint">
        Your pets won't get hungry, bored or tired, won't grow up and won't run away. You can't play with them until you're back.
      </p>
      {sitterOn(c) ? (
        <p role="status">The pet sitter has your pets.</p>
      ) : asking ? (
        <div class="confirm stack" role="alertdialog" aria-label="Confirm pet sitter" ref={dialog}>
          <p>Leave your pets with the sitter? You can't play with them until you press I'm back.</p>
          <div class="actions two">
            <PixelButton onClick={() => void leave()}>Leave them</PixelButton>
            <PixelButton variant="plain" onClick={() => setAsking(false)}>
              Cancel
            </PixelButton>
          </div>
        </div>
      ) : (
        <PixelButton onClick={() => setAsking(true)}>Leave pets with the sitter</PixelButton>
      )}
    </section>
  );
}

/**
 * The freeze report: what the app logged about stalled frames, dropped canvases and errors, to copy and send after the
 * screen froze. Where copying is blocked, the report shows in a box to select by hand.
 */
function FreezeReport() {
  const [shown, setShown] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [plain, setPlain] = useState(plainCorners);
  const copy = async (): Promise<void> => {
    const report = diagnosticsReport();
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      setShown(report);
      setMessage("Couldn't copy. Select the text below and copy it.");
      return;
    }
    sfx.play('tap');
    setMessage('Freeze report copied.');
  };
  return (
    <section class="panel notch stack">
      <h3>Freeze report</h3>
      <p class="hint">If the screen freezes, press Back, then copy this report and send it to us. It has no pet names or codes in it.</p>
      <div class="actions two">
        <PixelButton variant="plain" onClick={() => void copy()}>
          Copy report
        </PixelButton>
        <PixelButton variant="plain" onClick={() => setShown(shown === null ? diagnosticsReport() : null)}>
          {shown === null ? 'Show report' : 'Hide report'}
        </PixelButton>
      </div>
      <PixelButton
        variant="plain"
        aria-pressed={plain}
        onClick={() => {
          setPlainCorners(!plain);
          setPlain(!plain);
        }}
      >
        {plain ? 'Plain corners: on' : 'Plain corners: off'}
      </PixelButton>
      <p class="hint">Plain corners draws boxes without their notched corners. Try it if the screen keeps freezing.</p>
      {message && <p role="status">{message}</p>}
      {shown !== null && <textarea class="pixel-input notch" readOnly rows={8} aria-label="Freeze report" value={shown} />}
    </section>
  );
}

/** Whether the app is set up to work with the network off. Nothing shows until the check is done. */
function OfflineStatus() {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void offlineReady().then((r) => live && setReady(r));
    return () => {
      live = false;
    };
  }, []);
  if (ready === null) return null;
  return <p class="hint">{ready ? 'Ready for offline play' : 'Connect once to finish setting up offline play.'}</p>;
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
      <GoingAway c={c} />
      <Backup c={c} />
      <Restore />
      <MovePhone />
      <InstallCard where="settings" now={now()} />
      <FreezeReport />
      <OfflineStatus />
      <p class="hint">
        {STORAGE_TEXT[storage.value]} · Version {__APP_VERSION__}
      </p>
      <NavBar current="settings" />
    </main>
  );
}
