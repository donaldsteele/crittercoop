import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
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
import { MessageLine, MoveIcon, PlanPicker, SparCodePanel, WrongScreenNotice, runSpar, sparErrorText } from '../components/sparParts';
import type { Fight, Message } from '../components/sparParts';
import { giftOrTeamNotice } from '../giftText';
import { navigate } from '../router';
import { clearLockedSpar, loadLockedSpar, sparLink, stashPendingSpar } from '../sharing';
import type { LockedSpar } from '../sharing';
import { MOVE_NAMES, friendCodeText, lockedCodeHint, refusalText } from '../sparText';
import { gameEnv, now, onboarding } from '../state';
import { Onboarding } from './Onboarding';

type Locked = LockedSpar & { payload: SparPayload };
type Phase =
  | { step: 'locked'; warn: boolean }
  | { step: 'pick' }
  | { step: 'plan'; petId: PetId }
  /** `myCode` is shown for the friend after the fight; `fromLock` when it is the locked code they may already have. */
  | { step: 'fight' | 'result'; petId: PetId; fight: Fight; myCode: string; fromLock: boolean };

/** No coop yet: keep the code through onboarding; the greeting's Continue comes back here. */
function OnboardThenSpar({ code }: { code: string }) {
  useEffect(() => stashPendingSpar(code), [code]);
  return <Onboarding />;
}

/**
 * Fight the friend's code. With a plan you locked on the Spar screen (the camera opened their link), watch the
 * same fight they saw; a reply to that lock plays at once. Otherwise pick a pet, plan and Lock: the fight plays at
 * once, then your code (a reply to theirs) is shown.
 */
function SparWithFriend({ c, theirs, theirCode, locked }: { c: CoopState; theirs: SparPayload; theirCode: string; locked: Locked | null }) {
  // A reply to your lock can only be fought with that lock (checked before this screen opens).
  const isReply = locked !== null && theirs.replyTo !== 0 && theirs.replyTo === locked.payload.nonce;
  const [phase, setPhase] = useState<Phase>(locked ? { step: 'locked', warn: false } : { step: 'pick' });
  const [plan, setPlan] = useState<Plan>(['pounce', 'pounce', 'pounce']);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const t = now();
  const them = theirs.pet.name;
  const card = <PetPreviewCard pet={theirs.pet} kind="spar" fromCoop={theirs.senderCoopName} />;

  const fail = (m: Message): void => {
    sfx.play('error');
    setMessage(m);
  };

  /** Apply the fight with `mine` and play it. */
  const fight = async (mine: SparPayload, myCode: string, fromLock: boolean): Promise<boolean> => {
    setBusy(true);
    const lockedNonce = locked?.payload.nonce ?? null;
    const r = await runSpar((s, env) => applySpar(s, { mode: 'friend', mine, theirs, theirCode, lockedNonce }, env));
    setBusy(false);
    if (!r.ok) {
      fail(sparErrorText(mine.pet.name, r.error));
      return false;
    }
    clearLockedSpar(); // a lock never outlives a friend fight, whichever plan was used
    setMessage(null);
    setPhase({ step: 'fight', petId: mine.pet.id, fight: r.fight, myCode, fromLock });
    return true;
  };

  const watch = async (): Promise<void> => {
    if (busy || !locked) return;
    sfx.play('tap');
    await fight(locked.payload, locked.code, true);
  };

  // The friend's reply to your lock: no choice to make, so the fight starts at once.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!isReply || autoStarted.current) return;
    autoStarted.current = true;
    void watch();
  }, [isReply]);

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
          <p>
            {phase.fromLock
              ? lockedCodeHint(theirs.senderCoopName)
              : `Show your code to ${theirs.senderCoopName} so they can watch too.`}
          </p>
        </SparCodePanel>
      </SparResultCard>
    );
  }

  if (phase.step === 'locked' && locked) {
    const name = c.pets[locked.petId]?.pet.name ?? locked.payload.pet.name;
    return (
      <>
        {card}
        <section class="panel notch stack">
          <button type="button" class="locked-watch notch" disabled={busy} onClick={() => void watch()}>
            <strong>Watch with your locked plan</strong>
            <span class="locked-plan">
              <span>{name}</span>
              {locked.payload.plan.map((m, i) => (
                <MoveIcon key={i} move={m} label={`Round ${i + 1}: ${MOVE_NAMES[m]}`} />
              ))}
            </span>
          </button>
          {isReply ? null : phase.warn ? (
            <div class="confirm notch stack">
              <p>This starts a different fight from the one your friend saw.</p>
              <div class="actions two">
                <PixelButton onClick={() => setPhase({ step: 'pick' })}>Continue</PixelButton>
                <PixelButton variant="plain" onClick={() => setPhase({ step: 'locked', warn: false })}>
                  Back
                </PixelButton>
              </div>
            </div>
          ) : (
            <PixelButton variant="plain" onClick={() => setPhase({ step: 'locked', warn: true })}>
              Pick a different plan
            </PixelButton>
          )}
          <MessageLine message={message} />
        </section>
      </>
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
        // Your code answers theirs, so their phone fights it only with the plan they locked.
        mine = makeSparPayload(c, pet.id, plan, gameEnv(), theirs.nonce);
      } catch {
        return fail(sparErrorText(pet.name, 'cannot-spar'));
      }
      await fight(mine, encodeSparCode(mine), false);
    };
    return (
      <>
        {card}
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
      {card}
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
  // Your locked plan, read once per code: the fight clears it, and a reply must still show its result after that.
  const locked = useMemo(() => (home ? loadLockedSpar(home, now()) : null), [code, ready]);

  if (isSpar && !ready && (c !== null || playHere || !isIosSafari() || isStandalone())) {
    return <OnboardThenSpar code={code} />;
  }
  const checked = home ? checkFriendCode(home, code, locked?.payload.nonce ?? null) : decoded.ok && decoded.kind !== 'spar' ? { ok: false as const, error: 'not-spar' as const } : decoded;
  const error: Message | null = checked.ok ? null : friendCodeText(checked.error);
  const theirs = decoded.ok && decoded.kind === 'spar' ? decoded.payload : null;

  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Spar</h2>
      </header>
      {!checked.ok && (checked.error === 'gift' || checked.error === 'team') ? (
        <WrongScreenNotice {...giftOrTeamNotice(checked.error, code)} />
      ) : !checked.ok && checked.error === 'not-spar' ? (
        <WrongScreenNotice text={friendCodeText('not-spar').text} button="Open in Adopt" hash={`#/adopt/${code}`} />
      ) : error || !theirs ? (
        <MessageLine message={error} />
      ) : home ? (
        <SparWithFriend key={code} c={home} theirs={theirs} theirCode={code} locked={locked} />
      ) : (
        <>
          <PetPreviewCard pet={theirs.pet} kind="spar" fromCoop={theirs.senderCoopName} />
          <HomeScreenPanel link={sparLink(code)} onPlayHere={() => setPlayHere(true)}>
            <p>Open Critter Coop and tap Spar → Scan.</p>
          </HomeScreenPanel>
        </>
      )}
      {(ready || error) && <NavBar current="sparCode" />}
    </main>
  );
}
