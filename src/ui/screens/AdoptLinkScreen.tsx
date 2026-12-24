import { useEffect, useMemo, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { adopt } from '../../core/coop';
import { decodeAnyCode, decodeShareCode } from '../../core/sharecode';
import type { SharePayload } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { isIosSafari, isStandalone } from '../../platform/install';
import { HomeScreenPanel } from '../components/HomeScreenPanel';
import { NavBar } from '../components/NavBar';
import { SparCodeNotice, WrongScreenNotice } from '../components/sparParts';
import { PetPreviewCard } from '../components/PetPreviewCard';
import { UpdateButton } from '../components/UpdateButton';
import { PixelButton } from '../components/PixelButton';
import { giftOrTeamNotice } from '../giftText';
import { navigate } from '../router';
import { adoptLink, stashPendingAdopt } from '../sharing';
import { onboarding, runOp } from '../state';
import { GAME_NIGHT_CODE } from '../sparText';
import { Onboarding } from './Onboarding';

const BROKEN = 'This code looks broken. Ask your friend to send it again.';
const NEWER = 'This pet needs a newer Critter Coop.';

function adoptError(error: string, p: SharePayload): string {
  if (error === 'already-have') return `You already have ${p.pet.name}!`;
  if (error === 'already-adopted') return "You've already adopted this egg.";
  if (error === 'own-egg') return "That's your own egg!";
  return "Couldn't adopt right now. Try again.";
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

function SparCodeHere({ code }: { code: string }) {
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Adopt</h2>
      </header>
      <SparCodeNotice code={code} />
      <NavBar current="adoptCode" />
    </main>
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
  const isSpar = useMemo(() => {
    const any = decodeAnyCode(code);
    return any.ok && any.kind === 'spar';
  }, [code]);
  const [playHere, setPlayHere] = useState(false);
  const ready = c !== null && !onboarding.value;

  if (isSpar) return <SparCodeHere code={code} />;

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
        ) : decoded.error === 'game-night' ? (
          <p role="alert">{GAME_NIGHT_CODE}</p>
        ) : decoded.error === 'gift' || decoded.error === 'team' ? (
          <WrongScreenNotice {...giftOrTeamNotice(decoded.error, code)} />
        ) : (
          <div class="stack">
            <p role="alert">{NEWER}</p>
            <UpdateButton />
          </div>
        )
      ) : (
        <>
          <PetPreviewCard pet={decoded.payload.pet} kind={decoded.payload.kind} fromCoop={decoded.payload.senderCoopName} />
          {ready ? (
            <AdoptAction key={code} payload={decoded.payload} />
          ) : (
            <HomeScreenPanel link={adoptLink(code)} onPlayHere={() => setPlayHere(true)}>
              <ol class="steps">
                <li>Open Critter Coop from your home screen.</li>
                <li>Tap Adopt → Paste link.</li>
              </ol>
            </HomeScreenPanel>
          )}
        </>
      )}
      {(ready || !decoded.ok) && <NavBar current="adoptCode" />}
    </main>
  );
}
