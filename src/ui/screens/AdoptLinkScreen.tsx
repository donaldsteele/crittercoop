import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { adopt } from '../../core/coop';
import { decodeShareCode } from '../../core/sharecode';
import type { SharePayload } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { isIosSafari, isStandalone } from '../../platform/install';
import { NavBar } from '../components/NavBar';
import { PetPreviewCard } from '../components/PetPreviewCard';
import { PixelButton } from '../components/PixelButton';
import { navigate } from '../router';
import { adoptLink, copyText, stashPendingAdopt } from '../sharing';
import { onboarding, runOp } from '../state';
import { Onboarding } from './Onboarding';

const BROKEN = 'This code looks broken. Ask your friend to send it again.';
const NEWER = 'This pet needs a newer Critter Coop.';

function adoptError(error: string, p: SharePayload): string {
  if (error === 'already-have') return `You already have ${p.pet.name}!`;
  if (error === 'already-adopted') return "You've already adopted this egg.";
  if (error === 'own-egg') return "That's your own egg!";
  return "Couldn't adopt right now. Try again.";
}

function update(): void {
  // TASK 16: replace with applyUpdate() from the PWA update module once it exists.
  location.reload();
}

/** There's a coop here: one tap adopts. */
function AdoptAction({ payload }: { payload: SharePayload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const r = await runOp((s, env) => adopt(s, payload, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(adoptError(r.error, payload));
      return;
    }
    sfx.play('love');
    navigate(r.petId ? `#/pet/${r.petId}` : '#/');
  };
  return (
    <>
      <PixelButton disabled={busy} onClick={() => void go()}>
        Adopt
      </PixelButton>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

/** No coop on iOS Safari: the home-screen app has its own storage, so point there first. */
function HomeScreenPanel({ code, onPlayHere }: { code: string; onPlayHere: () => void }) {
  const linkRef = useRef<HTMLParagraphElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const link = adoptLink(code);
  const copy = async (): Promise<void> => {
    const ok = await copyText(link, linkRef.current);
    setStatus(ok ? 'Link copied!' : 'Copy the selected link.');
  };
  return (
    <section class="panel notch stack">
      <p>Critter Coop on your home screen keeps its own pets.</p>
      <ol class="steps">
        <li>Open Critter Coop from your home screen.</li>
        <li>Tap Adopt → Paste link.</li>
      </ol>
      <p class="share-link notch" ref={linkRef}>
        {link}
      </p>
      <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
      {status && <p role="status">{status}</p>}
      <PixelButton variant="plain" onClick={onPlayHere}>
        Or play here in Safari
      </PixelButton>
    </section>
  );
}

/** No coop yet: keep the code through onboarding; the greeting's Continue comes back here. */
function OnboardThenAdopt({ code }: { code: string }) {
  useEffect(() => stashPendingAdopt(code), [code]);
  return <Onboarding />;
}

/** `#/adopt/<code>`: preview a friend's pet and adopt it. */
export function AdoptLinkScreen({ code, c }: { code: string; c: CoopState | null }) {
  const decoded = useMemo(() => decodeShareCode(code), [code]);
  const [playHere, setPlayHere] = useState(false);
  const ready = c !== null && !onboarding.value;

  if (decoded.ok && !ready && (c !== null || playHere || !isIosSafari() || isStandalone())) {
    return <OnboardThenAdopt code={code} />;
  }
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Adopt</h2>
      </header>
      {!decoded.ok ? (
        decoded.error === 'corrupt' ? (
          <p role="alert">{BROKEN}</p>
        ) : (
          <div class="stack">
            <p role="alert">{NEWER}</p>
            <PixelButton onClick={update}>Update</PixelButton>
          </div>
        )
      ) : (
        <>
          <PetPreviewCard pet={decoded.payload.pet} kind={decoded.payload.kind} fromCoop={decoded.payload.senderCoopName} />
          {ready ? (
            <AdoptAction key={code} payload={decoded.payload} />
          ) : (
            <HomeScreenPanel code={code} onPlayHere={() => setPlayHere(true)} />
          )}
        </>
      )}
      {(ready || !decoded.ok) && <NavBar current="adoptCode" />}
    </main>
  );
}
