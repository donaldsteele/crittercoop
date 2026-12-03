import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { createRng } from '../../core/rng';
import { advance } from '../../core/needs';
import { MOVES, decodeAnyCode, encodeSparCode, extractLink } from '../../core/sharecode';
import type { Move, Plan, SparPayload } from '../../core/sharecode';
import { pickPlan } from '../../core/spar';
import type { SparResult } from '../../core/spar';
import { applySpar, canSpar, checkFriendCode, makeSparPayload, opponentPayload } from '../../core/sparOps';
import type { SparMode } from '../../core/sparOps';
import type { CoopState, OpResult, Pet, PetId } from '../../core/types';
import { getSpecies } from '../../data';
import { drawSparIcon } from '../../render/sparArt';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { QrCode } from '../components/QrCode';
import { QrScanner } from '../components/QrScanner';
import { SparFight } from '../components/SparFight';
import { SparResultCard } from '../components/SparResultCard';
import type { SparOutcome } from '../components/SparResultCard';
import { UpdateButton } from '../components/UpdateButton';
import { navigate } from '../router';
import { sparLink, useCopyLink } from '../sharing';
import { MOVE_NAMES, friendCodeText, refusalText } from '../sparText';
import { gameEnv, now, runOp } from '../state';

const NO_CAMERA = 'Camera not available. Paste the link instead.';
const NOT_A_LINK = "That doesn't look like a Critter Coop link.";
const CANT_SPAR = "Couldn't spar right now. Try again.";

export interface Fight { result: SparResult; mySide: 'a' | 'b'; outcome: SparOutcome }
export type Message = { text: string; newer?: boolean };

/** Run a spar through runOp; on success, the fight to play. */
export async function runSpar(
  build: (c: CoopState, env: ReturnType<typeof gameEnv>) => OpResult<Omit<Fight, 'outcome'> & SparOutcome>,
): Promise<{ ok: true; fight: Fight } | { ok: false; error: string }> {
  const r = await runOp(build);
  if (!r.ok) return r;
  const { result, mySide, won, repeat, rewardFood, ribbon } = r;
  return { ok: true, fight: { result, mySide, outcome: { won, repeat, ribbon, ...(rewardFood === undefined ? {} : { rewardFood }) } } };
}

/** An error from a spar op, in words. */
export function sparErrorText(name: string, error: string): Message {
  if (error === 'own-code') return friendCodeText('own-code');
  if (error === 'asleep' || error === 'tired' || error === 'in-meadow' || error === 'no-pet') return { text: refusalText(name, error) };
  return { text: CANT_SPAR };
}

export function MessageLine({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <div class="stack">
      <p role="alert">{message.text}</p>
      {message.newer && <UpdateButton />}
    </div>
  );
}

function MoveIcon({ move, label }: { move: Move; label: string }) {
  return <PixelCanvas width={8} height={8} label={label} class="move-icon" draw={(ctx) => drawSparIcon(ctx, move, 0, 0, 1)} />;
}

/** Three round slots, each cycling Pounce → Guard → Trick, plus "Let <name> decide". Locked plans only show. */
export function PlanPicker({ pet, plan, onChange }: { pet: Pet; plan: Plan; onChange?: (plan: Plan) => void }) {
  const cycle = (i: number): void => {
    if (!onChange) return;
    sfx.play('tap');
    const next = [...plan] as Plan;
    next[i] = MOVES[(MOVES.indexOf(plan[i]!) + 1) % MOVES.length]!;
    onChange(next);
  };
  const decide = (): void => {
    sfx.play('tap');
    onChange?.(pickPlan(pet, createRng(gameEnv().randomU32())));
  };
  return (
    <section class="panel notch stack" aria-label="Your plan">
      <h3>{onChange ? 'Plan' : 'Plan locked'}</h3>
      <div class="plan-slots">
        {plan.map((m, i) =>
          onChange ? (
            <button key={i} type="button" class="plan-slot notch" aria-label={`Round ${i + 1}: ${MOVE_NAMES[m]}`} onClick={() => cycle(i)}>
              <span class="plan-round">Round {i + 1}</span>
              <MoveIcon move={m} label="" />
              <span class="plan-move">{MOVE_NAMES[m]}</span>
            </button>
          ) : (
            <div key={i} class="plan-slot locked notch" aria-label={`Round ${i + 1}: ${MOVE_NAMES[m]}`}>
              <span class="plan-round">Round {i + 1}</span>
              <MoveIcon move={m} label="" />
              <span class="plan-move">{MOVE_NAMES[m]}</span>
            </div>
          ),
        )}
      </div>
      {onChange && (
        <PixelButton variant="plain" onClick={decide}>
          Let {pet.name} decide
        </PixelButton>
      )}
    </section>
  );
}

/** Your spar code as a QR, with the link and Copy link. */
export function SparCodePanel({ code, children }: { code: string; children?: ComponentChildren }) {
  const link = sparLink(code);
  const { ref, status, copy } = useCopyLink<HTMLParagraphElement>(link);
  return (
    <section class="panel notch stack">
      {children}
      <QrCode text={link} label="Your spar QR code" />
      <p class="share-link notch" data-testid="spar-link" ref={ref}>
        {link}
      </p>
      <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

/** Scan friend (in-app camera) or Paste link; hands the scanned or pasted text on. */
function FriendCodeInput({ onCode }: { onCode: (text: string) => void }) {
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <section class="panel notch stack">
        {scanning ? (
          <>
            <QrScanner
              onResult={(raw) => {
                setScanning(false);
                onCode(raw);
              }}
              onUnavailable={() => {
                setScanning(false);
                setNote(NO_CAMERA);
                pasteRef.current?.focus();
              }}
            />
            <PixelButton variant="plain" onClick={() => setScanning(false)}>
              Stop
            </PixelButton>
          </>
        ) : (
          <PixelButton
            onClick={() => {
              setNote(null);
              setScanning(true);
            }}
          >
            Scan friend
          </PixelButton>
        )}
        {note && <p role="status">{note}</p>}
      </section>
      <form
        class="panel notch stack"
        onSubmit={(e) => {
          e.preventDefault();
          onCode(text);
        }}
      >
        <label class="field" for="spar-paste">
          Paste link
        </label>
        <textarea
          id="spar-paste"
          ref={pasteRef}
          class="pixel-input notch"
          rows={3}
          value={text}
          autocomplete="off"
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <PixelButton type="submit" disabled={text.trim() === ''}>
          Spar from link
        </PixelButton>
      </form>
    </>
  );
}

type Pick = { mode: 'friend' } | { mode: 'practice' | 'rival'; id: PetId | null };
type Phase =
  | { step: 'plan' }
  | { step: 'locked'; mine: SparPayload; code: string }
  | { step: 'fight' | 'result'; fight: Fight };

const MODES: { mode: SparMode; title: string; blurb: string }[] = [
  { mode: 'friend', title: 'Friend nearby', blurb: 'Swap codes' },
  { mode: 'practice', title: 'Practice', blurb: 'Your pets' },
  { mode: 'rival', title: 'Rival', blurb: 'Saved rivals' },
];

/** Practice partners or rivals to pick from. */
function OpponentList({ c, petId, pick, onPick }: { c: CoopState; petId: PetId; pick: Pick; onPick: (id: PetId) => void }) {
  const t = now();
  if (pick.mode === 'friend') return <p class="hint">Lock your plan, then swap codes with your friend.</p>;
  const rows =
    pick.mode === 'practice'
      ? Object.values(c.pets)
          .filter((e) => e.pet.id !== petId && e.life.place === 'coop')
          .map((e) => {
            const ok = canSpar(c, e.pet.id, t);
            return { id: e.pet.id, name: e.pet.name, info: ok.ok ? getSpecies(e.pet.genes.speciesId)?.name ?? '' : refusalText(e.pet.name, ok.reason), disabled: !ok.ok };
          })
      : [...(c.rivals ?? [])]
          .sort((a, b) => b.lastAt - a.lastAt)
          .map((r) => ({ id: r.petId, name: r.name, info: `${r.coopName} · W${r.w} L${r.l}`, disabled: false }));
  if (rows.length === 0) {
    return <p class="hint">{pick.mode === 'practice' ? 'No other pets in the Coop to practise with.' : 'No rivals yet. Spar a friend to meet one.'}</p>;
  }
  return (
    <ul class="opponents">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            class="opponent notch"
            aria-pressed={pick.id === r.id}
            disabled={r.disabled}
            onClick={() => {
              sfx.play('tap');
              onPick(r.id);
            }}
          >
            <strong>{r.name}</strong>
            <span>{r.info}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** `#/spar/pet/<petId>`: plan, choose an opponent (friend, practice or rival), fight and see the result. */
export function SparScreen({ c, petId }: { c: CoopState; petId: PetId }) {
  const stored = c.pets[petId];
  const [plan, setPlan] = useState<Plan>(['pounce', 'pounce', 'pounce']);
  const [pick, setPick] = useState<Pick>({ mode: 'friend' });
  const [phase, setPhase] = useState<Phase>({ step: 'plan' });
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  if (!stored) {
    return (
      <main class="screen">
        <p>That pet isn't here.</p>
        <a href="#/">Back to the coop</a>
        <NavBar current="spar" />
      </main>
    );
  }
  const pet = advance(stored, now()).pet;
  const ready = canSpar(c, petId, now());

  const fail = (text: Message): void => {
    sfx.play('error');
    setMessage(text);
  };

  const lock = (): void => {
    const check = canSpar(c, petId, now());
    if (!check.ok) return fail({ text: refusalText(pet.name, check.reason) });
    try {
      const mine = makeSparPayload(c, petId, plan, gameEnv());
      sfx.play('tap');
      setMessage(null);
      setPhase({ step: 'locked', mine, code: encodeSparCode(mine) });
    } catch {
      fail({ text: CANT_SPAR });
    }
  };

  const fightFriend = async (raw: string, mine: SparPayload): Promise<void> => {
    if (busy) return;
    const link = extractLink(raw);
    if (!link) return fail({ text: NOT_A_LINK });
    const checked = checkFriendCode(c, link.code);
    if (!checked.ok) return fail(friendCodeText(checked.error));
    setBusy(true);
    const r = await runSpar((s, env) => applySpar(s, { mode: 'friend', mine, theirs: checked.payload, theirCode: link.code }, env));
    setBusy(false);
    if (!r.ok) return fail(sparErrorText(pet.name, r.error));
    setMessage(null);
    setPhase({ step: 'fight', fight: r.fight });
  };

  const fightSolo = async (): Promise<void> => {
    if (busy || pick.mode === 'friend' || !pick.id) return;
    const id = pick.id;
    const mode = pick.mode;
    setBusy(true);
    const r = await runSpar((s, env) => {
      try {
        const mine = makeSparPayload(s, petId, plan, env);
        if (mode === 'practice') {
          const other = s.pets[id];
          if (!other) return { ok: false, error: 'no-pet' };
          const theirs = opponentPayload({ pet: advance(other, env.now()).pet, senderCoopId: s.coopId, senderCoopName: s.coopName }, env);
          return applySpar(s, { mode, mine, theirs, myOtherPetId: id }, env);
        }
        const rival = (s.rivals ?? []).find((x) => x.petId === id);
        const d = rival ? decodeAnyCode(rival.code) : null;
        if (!rival || !d?.ok || d.kind !== 'spar') return { ok: false, error: 'bad-opponent' };
        const theirs = opponentPayload({ pet: d.payload.pet, senderCoopId: d.payload.senderCoopId, senderCoopName: d.payload.senderCoopName }, env);
        return applySpar(s, { mode, mine, theirs, theirCode: rival.code }, env);
      } catch {
        return { ok: false, error: 'cannot-spar' };
      }
    });
    setBusy(false);
    if (!r.ok) {
      // A refusal names whichever of your pets can't spar: this one first, then the practice partner.
      const who = mode === 'practice' && canSpar(c, petId, now()).ok ? c.pets[id]?.pet.name ?? pet.name : pet.name;
      return fail(sparErrorText(who, r.error));
    }
    setMessage(null);
    setPhase({ step: 'fight', fight: r.fight });
  };

  const rematch = (): void => {
    sfx.play('tap');
    setPhase({ step: 'plan' });
  };
  const done = (): void => {
    sfx.play('tap');
    navigate(`#/pet/${petId}`);
  };

  let body;
  if (phase.step === 'fight') {
    body = <SparFight result={phase.fight.result} mySide={phase.fight.mySide} onDone={() => setPhase({ step: 'result', fight: phase.fight })} />;
  } else if (phase.step === 'result') {
    body = <SparResultCard {...phase.fight} onRematch={rematch} onDone={done} />;
  } else if (phase.step === 'locked') {
    body = (
      <>
        <PlanPicker pet={pet} plan={phase.mine.plan} />
        <SparCodePanel code={phase.code}>
          <p>Show this to your friend, then scan theirs.</p>
        </SparCodePanel>
        <FriendCodeInput onCode={(raw) => void fightFriend(raw, phase.mine)} />
        <MessageLine message={message} />
        <PixelButton
          variant="plain"
          onClick={() => {
            setMessage(null);
            setPhase({ step: 'plan' });
          }}
        >
          Start over
        </PixelButton>
      </>
    );
  } else {
    body = (
      <>
        <PlanPicker pet={pet} plan={plan} onChange={setPlan} />
        <section class="panel notch stack" aria-label="Opponent">
          <h3>Opponent</h3>
          <div class="spar-modes">
            {MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                class="spar-mode notch"
                aria-pressed={pick.mode === m.mode}
                onClick={() => {
                  sfx.play('tap');
                  setMessage(null);
                  setPick(m.mode === 'friend' ? { mode: 'friend' } : { mode: m.mode, id: pick.mode === m.mode ? pick.id : null });
                }}
              >
                <strong>{m.title}</strong>
                <span>{m.blurb}</span>
              </button>
            ))}
          </div>
          <OpponentList c={c} petId={petId} pick={pick} onPick={(id) => pick.mode !== 'friend' && setPick({ mode: pick.mode, id })} />
          {!ready.ok && <p class="hint">{refusalText(pet.name, ready.reason)}</p>}
          {pick.mode === 'friend' ? (
            <PixelButton disabled={!ready.ok} onClick={lock}>
              Lock plan
            </PixelButton>
          ) : (
            <PixelButton disabled={!ready.ok || !pick.id || busy} onClick={() => void fightSolo()}>
              Start spar
            </PixelButton>
          )}
        </section>
        <MessageLine message={message} />
      </>
    );
  }

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Spar</h2>
          <p class="sub">{pet.name}</p>
        </div>
      </header>
      {body}
      {phase.step !== 'fight' && (
        <a href={`#/pet/${petId}`}>Back to {pet.name}</a>
      )}
      <NavBar current="spar" />
    </main>
  );
}
