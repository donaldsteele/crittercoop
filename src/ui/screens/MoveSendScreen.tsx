import { useEffect, useState } from 'preact/hooks';
import type { CoopState } from '../../core/types';
import { exportBackup } from '../../store/backup';
import { makeFrames } from '../../store/transfer';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrCode } from '../components/QrCode';
import { currentSave } from '../state';

const FRAME_MS = 600;
const BROKEN = "Couldn't make the codes. Try Back up in Settings instead.";

/**
 * `#/move/send`: the old phone shows the coop as a loop of QR codes. The loop is the point of the screen, so it keeps
 * running under reduced motion; Pause stops it. The coop stays on this phone.
 */
export function MoveSendScreen({ c }: { c: CoopState }) {
  const [frames, setFrames] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let live = true;
    const save = currentSave();
    if (!save) return;
    void (async () => {
      try {
        const f = await makeFrames(exportBackup(save));
        if (live) setFrames(f);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
    // The frames are made once, from the coop as it is when the screen opens: a moving coop must not change under the scanner.
  }, []);
  const n = frames?.length ?? 0;
  useEffect(() => {
    if (paused || n < 2) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % n), FRAME_MS);
    return () => clearInterval(timer);
  }, [paused, n]);
  const frame = frames?.[at];
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Move to a new phone</h2>
          <p class="sub">{c.coopName}</p>
        </div>
      </header>
      <section class="panel notch stack center">
        <p>On the new phone, open Critter Coop and choose Move a coop here. Hold the phones close until it says done.</p>
        {failed && <p role="alert">{BROKEN}</p>}
        {frame !== undefined && (
          <>
            <QrCode text={frame} label={`Move code ${at + 1} of ${n}`} level="L" dataFrame={frame} />
            <p class="big">{`Code ${at + 1} of ${n}`}</p>
            {n > 1 && (
              <PixelButton variant="plain" aria-pressed={paused} onClick={() => setPaused(!paused)}>
                {paused ? 'Resume' : 'Pause'}
              </PixelButton>
            )}
          </>
        )}
        <p class="hint">After the move, both phones have this coop. Keep playing on the new one.</p>
      </section>
      <NavBar current="moveSend" />
    </main>
  );
}
