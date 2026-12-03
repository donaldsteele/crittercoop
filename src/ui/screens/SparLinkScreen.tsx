import { useEffect, useMemo, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { advance } from '../../core/needs';
import { decodeAnyCode, encodeSparCode } from '../../core/sharecode';
import type { Plan, SparPayload } from '../../core/sharecode';
import { applySpar, canSpar, checkFriendCode, makeSparPayload } from '../../core/sparOps';
import type { CoopState, PetId } from '../../core/types';
import { getSpecies } from '../../data';
import { isIosSafari, isStandalone } from '../../platform/install';
import { HomeScreenPanel } from '../components/HomeScreenPanel';
import { NavBar } from '../components/NavBar';
import { PetPreviewCard } from '../components/PetPreviewCard';
import { PixelButton } from '../components/PixelButton';
import { SparFight } from '../components/SparFight';
import { SparResultCard } from '../components/SparResultCard';
import { navigate } from '../router';
import { sparLink, stashPendingSpar } from '../sharing';
import { friendCodeText, refusalText } from '../sparText';
import { gameEnv, now, onboarding } from '../state';
import { Onboarding } from './Onboarding';
import { MessageLine, PlanPicker, SparCodePanel, runSpar, sparErrorText } from './SparScreen';
import type { Fight, Message } from './SparScreen';

type Phase =
  | { step: 'pick' }
  | { step: 'plan'; petId: PetId }
  | { step: 'fight' | 'result'; petId: PetId; fight: Fight; myCode: string };

/** No coop yet: keep the code through onboarding; the greeting's Continue comes back here. */
function OnboardThenSpar({ code }: { code: string }) {
  useEffect(() => stashPendingSpar(code), [code]);
  return <Onboarding />;
}

/** Pick one of your Coop pets, plan, Lock: the fight plays at once, then your code is shown for the friend. */
function SparWithFriend({ c, theirs, theirCode }: { c: CoopState; theirs: SparPayload; theirCode: string }) {
  const [phase, setPhase] = useState<Phase>({ step: 'pick' });
  const [plan, setPlan] = useState<Plan>(['pounce', 'pounce', 'pounce']);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const t = now();
  const them = theirs.pet.name;

  const fail = (m: Message): void => {
    sfx.play('error');
    setMessage(m);
  };

  if (phase.step === 'fight') {
    return <SparFight result={phase.fight.result} mySide={phase.fight.mySide} onDone={() => setPhase({ ...phase, step: 'result' })} />;
  }
  if (phase.step === 'result') {
    return (
      <SparResultCard
        {...phase.fight}
        // A friend rematch needs a fresh swap of codes, so it starts from the usual spar screen.
        onRematch={() => navigate(`#/spar/pet/${phase.petId}`)}
        onDone={() => navigate(`#/pet/${phase.petId}`)}
      >
        <SparCodePanel code={phase.myCode}>
          <p>Show your code to {theirs.senderCoopName} so they can watch too.</p>
        </SparCodePanel>
      </SparResultCard>
    );
  }

  if (phase.step === 'plan') {
    const stored = c.pets[phase.petId];
    if (!stored) return <p>That pet isn't here.</p>;
    const pet = advance(stored, t).pet;
    const lock = async (): Promise<void> => {
      if (busy) return;
      const check = canSpar(c, pet.id, now());
      if (!check.ok) return fail({ text: refusalText(pet.name, check.reason) });
      let mine: SparPayload;
      try {
        mine = makeSparPayload(c, pet.id, plan, gameEnv());
      } catch {
        return fail(sparErrorText(pet.name, 'cannot-spar'));
      }
      setBusy(true);
      const r = await runSpar((s, env) => applySpar(s, { mode: 'friend', mine, theirs, theirCode }, env));
      setBusy(false);
      if (!r.ok) return fail(sparErrorText(pet.name, r.error));
      setMessage(null);
      setPhase({ step: 'fight', petId: pet.id, fight: r.fight, myCode: encodeSparCode(mine) });
    };
    return (
      <>
        <PetPreviewCard pet={theirs.pet} kind="spar" fromCoop={theirs.senderCoopName} />
        <PlanPicker pet={pet} plan={plan} onChange={setPlan} />
        <PixelButton disabled={busy} onClick={() => void lock()}>
          Lock plan
        </PixelButton>
        <MessageLine message={message} />
        <PixelButton
          variant="plain"
          onClick={() => {
            setMessage(null);
            setPhase({ step: 'pick' });
          }}
        >
          Pick another pet
        </PixelButton>
      </>
    );
  }

  const pets = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  return (
    <>
      <PetPreviewCard pet={theirs.pet} kind="spar" fromCoop={theirs.senderCoopName} />
      <section class="panel notch stack">
        <h3>Pick a pet to spar with {them}</h3>
        {pets.length === 0 ? (
          <p class="hint">No pets in the coop right now. Bring some back from the Meadow.</p>
        ) : (
          <ul class="opponents">
            {pets.map((e) => {
              const ok = canSpar(c, e.pet.id, t);
              return (
                <li key={e.pet.id}>
                  <button
                    type="button"
                    class="opponent notch"
                    disabled={!ok.ok}
                    onClick={() => {
                      sfx.play('tap');
                      setPhase({ step: 'plan', petId: e.pet.id });
                    }}
                  >
                    <strong>{e.pet.name}</strong>
                    <span>{ok.ok ? getSpecies(e.pet.genes.speciesId)?.name ?? '' : refusalText(e.pet.name, ok.reason)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/** `#/spar/<code>`: a friend's spar code opened from the camera app or a tapped link. */
export function SparLinkScreen({ code, c }: { code: string; c: CoopState | null }) {
  const decoded = useMemo(() => decodeAnyCode(code), [code]);
  const [playHere, setPlayHere] = useState(false);
  const home = c !== null && !onboarding.value ? c : null;
  const ready = home !== null;
  const isSpar = decoded.ok && decoded.kind === 'spar';

  if (isSpar && !ready && (c !== null || playHere || !isIosSafari() || isStandalone())) {
    return <OnboardThenSpar code={code} />;
  }
  const checked = home ? checkFriendCode(home, code) : decoded.ok && decoded.kind !== 'spar' ? { ok: false as const, error: 'not-spar' as const } : decoded;
  const error: Message | null = checked.ok ? null : friendCodeText(checked.error);
  const theirs = decoded.ok && decoded.kind === 'spar' ? decoded.payload : null;

  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Spar</h2>
      </header>
      {error || !theirs ? (
        <MessageLine message={error} />
      ) : (
        <>
          {!home && <PetPreviewCard pet={theirs.pet} kind="spar" fromCoop={theirs.senderCoopName} />}
          {home ? (
            <SparWithFriend key={code} c={home} theirs={theirs} theirCode={code} />
          ) : (
            <HomeScreenPanel link={sparLink(code)} onPlayHere={() => setPlayHere(true)}>
              <p>Open Critter Coop and tap Spar → Scan.</p>
            </HomeScreenPanel>
          )}
        </>
      )}
      {(ready || error) && <NavBar current="sparCode" />}
    </main>
  );
}
