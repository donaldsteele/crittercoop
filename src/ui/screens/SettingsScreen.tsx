import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { renameCoop } from '../../core/coop';
import { COMFORT_KEYS, setComfort } from '../../core/comfort';
import { keeperOf, setKeeper } from '../../core/keeper';
import { seasonMode, seasonNow, setSeasons } from '../../core/season';
import type { SeasonMode } from '../../core/season';
import { sitterOn, startSitter } from '../../core/sitter';
import { COOP_NAME_MAX, sanitizeName, sanitizeTyping } from '../../core/names';
import type { ComfortKey, CoopState } from '../../core/types';
import { KEEPER_BLOCKS, drawKeeper } from '../../render/keeperArt';
import { softDensity } from '../../render/soft/softKit';
import { comfortOf, readMedia } from '../comfort';
import { KeeperCreator } from '../components/KeeperCreator';
import { PixelCanvas } from '../components/PixelCanvas';
import { RestoreBackup } from '../components/RestoreBackup';
import { InstallCard } from '../components/InstallCard';
import { offlineReady } from '../../platform/offline';
import { backupFileName, exportBackup } from '../../store/backup';
import type { SaveFile } from '../../store/save';
import { downloadFile } from '../download';
import { NavBar } from '../components/NavBar';
import { diagnosticsReport, plainCorners, setPlainCorners } from '../../platform/diagnostics';
import { PixelButton } from '../components/PixelButton';
import { SoundToggle } from '../components/SoundToggle';
import { navigate } from '../router';
import { CANCEL, CHANGE, SETTINGS_HEAD } from '../keeperText';
import { MODE_LABELS, OFF_TEXT, SEASONS_HEAD, SEASONS_HINT, nowText } from '../seasonText';
import { currentSave, now, runOp, storage } from '../state';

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

/** The keeper preview's block size: a 144 px keeper, standing, in CSS px, backed at the screen's soft density (1:1). */
const KEEPER_P = 6;
const KEEPER_SIZE = KEEPER_BLOCKS * KEEPER_P;

function Keeper({ c }: { c: CoopState }) {
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLElement>(null);
  const opened = useRef(false);
  const look = keeperOf(c);
  const density = softDensity();
  // Focus follows the swap: to the creator's heading on open, back to "Change how you look" on Done or Cancel.
  useEffect(() => {
    if (!opened.current && !editing) return;
    opened.current = true;
    box.current?.querySelector<HTMLElement>(editing ? '.keeper-head' : '.keeper-change')?.focus();
  }, [editing]);
  const close = (): void => setEditing(false);
  return (
    <section ref={box} class="panel notch stack">
      <h3>{SETTINGS_HEAD}</h3>
      {editing ? (
        <KeeperCreator
          start={look}
          onDone={(l) => {
            void runOp((cur) => setKeeper(cur, l)).then((r) => {
              if (r.ok) close(); // as in the world: a refused look keeps the creator open
            });
          }}
          onLater={close}
          laterLabel={CANCEL}
        />
      ) : (
        <>
          <PixelCanvas
            width={KEEPER_SIZE}
            height={KEEPER_SIZE}
            density={density}
            smooth
            label="Your keeper"
            class="keeper-preview"
            maxFps={4}
            draw={(ctx) => drawKeeper(ctx, look, 0, 0, KEEPER_P, 'down', 0, density)}
          />
          <PixelButton
            variant="plain"
            class="keeper-change"
            onClick={() => {
              sfx.play('tap');
              setEditing(true);
            }}
          >
            {CHANGE}
          </PixelButton>
        </>
      )}
    </section>
  );
}

const COMFORT_LABELS: Record<ComfortKey, string> = { big: 'Big text', contrast: 'High contrast', slow: 'Slower games' };

function Comfort({ c }: { c: CoopState }) {
  const on = comfortOf(c.settings, readMedia());
  return (
    <section class="panel notch stack">
      <h3>Comfort</h3>
      {COMFORT_KEYS.map((key) => (
        <PixelButton
          key={key}
          variant="plain"
          aria-pressed={on[key]}
          onClick={() => {
            void runOp((cur) => setComfort(cur, key, !comfortOf(cur.settings, readMedia())[key]));
            sfx.play('tap');
          }}
        >
          {COMFORT_LABELS[key]}: {on[key] ? 'on' : 'off'}
        </PixelButton>
      ))}
      <p class="hint">Slower games gives you more time in games and spars. Medals need the same scores.</p>
    </section>
  );
}

const SEASON_MODES: readonly SeasonMode[] = ['north', 'south', 'off'];

function Seasons({ c }: { c: CoopState }) {
  const mode = seasonMode(c.settings);
  return (
    <section class="panel notch stack">
      <h3>{SEASONS_HEAD}</h3>
      <div class="actions season-choice">
        {SEASON_MODES.map((m) => (
          <PixelButton
            key={m}
            variant="plain"
            aria-pressed={mode === m}
            onClick={() => {
              void runOp((cur) => setSeasons(cur, m, now()));
              sfx.play('tap');
            }}
          >
            {MODE_LABELS[m]}
          </PixelButton>
        ))}
      </div>
      <p role="status">{mode === 'off' ? OFF_TEXT : nowText(seasonNow(c.settings, now()))}</p>
      <p class="hint">{SEASONS_HINT}</p>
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
      <Keeper c={c} />
      <Comfort c={c} />
      <Seasons c={c} />
      <GoingAway c={c} />
      <Backup c={c} />
      <RestoreBackup />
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
