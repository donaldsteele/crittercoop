import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { restoredCoop } from '../../core/coop';
import { parseBackup } from '../../store/backup';
import type { SaveFile } from '../../store/save';
import { addFrame, assemble, received } from '../../store/transfer';
import type { Collect } from '../../store/transfer';
import { RestoreBackup } from '../components/RestoreBackup';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrScanner } from '../components/QrScanner';
import { navigate } from '../router';
import { coop, now, onboarding, replaceCoop, showWelcome } from '../state';

const BAD = "That didn't come through right. Try again.";
const RESTARTED = 'Started over: those codes were from a different move.';
const NEWER = 'This coop is from a newer Critter Coop. Update this one first.';
const UNSUPPORTED = "This phone can't read these codes. Use a backup file instead.";
const NO_CAMERA = "Can't use the camera here. Use a backup file instead.";

/**
 * `#/move/receive`: the new phone's camera collects the old phone's codes, in any order, then replaces this phone's
 * coop with the moved one (the same steps as restoring a backup). Works before a coop exists.
 */
export function MoveReceiveScreen() {
  // `had`: a played coop, so the NavBar shows and Cancel goes to Settings. `replaces`: any coop at all (a named, unhatched
  // one counts) is what this move would replace.
  const had = coop.value !== null && !onboarding.value;
  const replaces = coop.value !== null;
  const [state, setState] = useState<Collect>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<SaveFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [noCamera, setNoCamera] = useState(false);
  const [stopped, setStopped] = useState<'newer' | 'unsupported' | null>(null);
  const [busy, setBusy] = useState(false);
  const collect = useRef<Collect>(null);
  const checking = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pending) dialog.current?.querySelector<HTMLButtonElement>(had ? 'button.plain' : 'button')?.focus();
  }, [pending, had]);

  const reset = (): void => {
    collect.current = null;
    setState(null);
  };
  const onFrame = (text: string): void => {
    if (checking.current || pending) return;
    const r = addFrame(collect.current, text);
    if (r.status === 'ignored' || r.status === 'repeat') return;
    collect.current = r.state;
    setState(r.state);
    setProblem(null);
    setNote(r.status === 'restart' ? RESTARTED : null);
    const { got, of } = received(r.state);
    if (got < of) return;
    checking.current = true;
    void (async () => {
      const whole = await assemble(r.state);
      const parsed = whole.ok ? parseBackup(whole.text) : null;
      checking.current = false;
      if (parsed?.ok) {
        setNote(null);
        setPending(parsed.save);
        return;
      }
      sfx.play('error');
      setNote(null);
      if (parsed && !parsed.ok && parsed.error === 'newer') {
        setStopped('newer'); // the same codes would only say it again: close the scanner
        reset();
        return;
      }
      if (!whole.ok && whole.error === 'unsupported') {
        setStopped('unsupported');
        reset();
        return;
      }
      setProblem(BAD);
      reset();
    })();
  };
  const leave = (): void => navigate(had ? '#/settings' : '#/');
  const restored = (saved: boolean): void => {
    onboarding.value = false;
    if (!saved) showWelcome("Moved for now, but this device can't save. Back up soon.");
    navigate('#/');
  };
  const use = async (): Promise<void> => {
    if (!pending || busy) return;
    setBusy(true);
    const r = await replaceCoop(restoredCoop(pending.coop, now()));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setPending(null);
      reset();
      setProblem(
        r.error === 'outdated'
          ? 'Updated in another tab. Reload, then move your coop.'
          : "Couldn't use that coop. Your coop is unchanged.",
      );
      return;
    }
    sfx.play('tap');
    // A moved coop is a whole coop: a fresh phone has nothing left to onboard. A sitter in it shows the sitter screen.
    onboarding.value = false;
    if (!r.saved) showWelcome("Moved for now, but this device can't save. Back up soon.");
    navigate('#/');
  };

  const { got, of } = received(state);
  const petCount = pending ? Object.keys(pending.coop.pets).length : 0;
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Move a coop here</h2>
      </header>
      {noCamera || stopped === 'unsupported' ? (
        <>
          <section class="panel notch stack">
            <p role="alert">{noCamera ? NO_CAMERA : UNSUPPORTED}</p>
          </section>
          <RestoreBackup onRestored={restored} />
          <section class="panel notch stack">
            <PixelButton variant="plain" onClick={leave}>
              Cancel
            </PixelButton>
          </section>
        </>
      ) : stopped === 'newer' ? (
        <section class="panel notch stack">
          <p role="alert">{NEWER}</p>
          <PixelButton variant="plain" onClick={leave}>
            Cancel
          </PixelButton>
        </section>
      ) : (
        <section class="panel notch stack">
          {pending ? (
            <div class="confirm stack" role="alertdialog" aria-label="Use this coop" ref={dialog}>
              <h3>{pending.coop.coopName}</h3>
              <p>{petCount === 1 ? '1 pet' : `${petCount} pets`}</p>
              {replaces && <p>This replaces the coop on this phone.</p>}
              <div class="actions two">
                <PixelButton disabled={busy} onClick={() => void use()}>
                  Use this coop
                </PixelButton>
                <PixelButton variant="plain" onClick={leave}>
                  Cancel
                </PixelButton>
              </div>
            </div>
          ) : (
            <>
              <p>On the old phone, open Settings and choose Move to a new phone. Point this camera at its codes.</p>
              <QrScanner continuous onResult={onFrame} onUnavailable={() => setNoCamera(true)} />
              <div role="status" aria-live="polite" class="stack">
                <p class="big">{of > 0 ? `Got ${got} of ${of}` : 'Waiting for the first code'}</p>
                {note && <p>{note}</p>}
                {problem && <p>{problem}</p>}
              </div>
              <PixelButton variant="plain" onClick={leave}>
                Cancel
              </PixelButton>
            </>
          )}
        </section>
      )}
      {had && <NavBar current="moveReceive" />}
    </main>
  );
}
