import { useRef, useState } from 'preact/hooks';
import { KitchenLink } from '../components/KitchenLink';
import { sfx } from '../../audio/sfx';
import { advance } from '../../core/needs';
import { decodeAnyCode, encodeSparCode, extractLink } from '../../core/sharecode';
import type { Plan, SparPayload } from '../../core/sharecode';
import { LEAGUE_COOP_ID, LEAGUE_TIERS, leaguePayload, opponentsOfTier, partnerPayload, progressOf } from '../../core/league';
import { startLive } from '../../core/sparLive';
import type { LiveSpar as Live } from '../../core/sparLive';
import { applySpar, canSpar, checkFriendCode, makeSparPayload, opponentPayload } from '../../core/sparOps';
import type { SparMode } from '../../core/sparOps';
import type { CoopState, Pet, PetId } from '../../core/types';
import { LEAGUE, LEAGUE_TIER_NAMES, getSpecies } from '../../data';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrScanner } from '../components/QrScanner';
import { LiveSpar } from '../components/LiveSpar';
import { SparFight } from '../components/SparFight';
import { TraitCard } from '../components/TraitCard';
import { SparResultCard } from '../components/SparResultCard';
import { CANT_SPAR, MessageLine, PlanPicker, SparCodePanel, runSpar, sparErrorText } from '../components/sparParts';
import type { Fight, Message } from '../components/sparParts';
import { navigate } from '../router';
import { clearLockedSpar, loadLockedSpar, saveLockedSpar } from '../sharing';
import { friendCodeText, lockedCodeHint, refusalText } from '../sparText';
import { gameEnv, now } from '../state';

const NO_CAMERA = 'Camera not available. Paste the link instead.';
const NOT_A_LINK = "That doesn't look like a Critter Coop link.";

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

type Pick =
  | { mode: 'friend' }
  | { mode: 'partner' }
  | { mode: 'practice' | 'rival'; id: PetId | null }
  /** `tier`: the tier on show (the pet's own until another is opened); `index`: the chosen opponent. */
  | { mode: 'league'; tier: number | null; index: number | null };
type Phase =
  | { step: 'plan' }
  | { step: 'locked'; mine: SparPayload; code: string }
  /** A League or Sparring partner fight played round by round; `leagueIndex` is the chosen League opponent (null for a partner). */
  | { step: 'live'; live: Live; mode: 'league' | 'partner'; leagueIndex: number | null }
  /** `shown`: after a friend fight, your locked code and the friend's coop name, in case they have not scanned it.
   *  `from`: the beat to start at (a live fight has already played its three rounds). */
  | { step: 'fight' | 'result'; fight: Fight; shown?: { code: string; friend: string }; from?: number };

const MODES: { mode: SparMode; title: string; blurb: string }[] = [
  { mode: 'friend', title: 'Friend nearby', blurb: 'Swap codes' },
  { mode: 'practice', title: 'Practice', blurb: 'Your pets' },
  { mode: 'rival', title: 'Rival', blurb: 'Saved rivals' },
  { mode: 'league', title: 'League', blurb: 'Eight tiers' },
  { mode: 'partner', title: 'Sparring partner', blurb: 'Always ready' },
];

/** The chosen opponent belongs to the tier on display. */
function leagueChoiceShown(pick: Extract<Pick, { mode: 'league' }>, current: number): boolean {
  const shown = pick.tier !== null && pick.tier <= current ? pick.tier : current;
  return pick.index !== null && LEAGUE[pick.index]?.tier === shown;
}

const tierName = (tier: number): string => `Tier ${tier} ${LEAGUE_TIER_NAMES[tier - 1] ?? ''}`.trim();

/** The League ladder: current tier, ribbons, the tier on show with its opponents, and a tier strip. */
function LeaguePanel({ c, petId, pick, onPick }: { c: CoopState; petId: PetId; pick: Extract<Pick, { mode: 'league' }>; onPick: (p: Extract<Pick, { mode: 'league' }>) => void }) {
  const entry = c.pets[petId]!;
  const prog = progressOf(entry.life);
  const shown = pick.tier !== null && pick.tier <= prog.tier ? pick.tier : prog.tier;
  const chosen = pick.index !== null && LEAGUE[pick.index]?.tier === shown ? LEAGUE[pick.index] : undefined;
  return (
    <div class="stack" role="group" aria-label="League">
      <p>
        <strong>{prog.champion ? 'League Champion' : tierName(prog.tier)}</strong> · Ribbons {entry.life.spar?.ribbons ?? 0}
      </p>
      <ul class="opponents">
        {opponentsOfTier(shown).map((o) => {
          const beaten = prog.beaten.includes(o.index);
          return (
            <li key={o.index}>
              <button
                type="button"
                class="opponent notch"
                aria-pressed={pick.index === o.index}
                onClick={() => {
                  sfx.play('tap');
                  onPick({ mode: 'league', tier: shown, index: o.index });
                }}
              >
                <strong>{o.pet.name}</strong>
                <span>
                  {o.trainer} · {getSpecies(o.pet.genes.speciesId)?.name ?? ''}
                  {beaten ? ' · beaten' : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {chosen && <TraitCard pet={chosen.pet} homeCoopId={c.coopId} />}
      <div class="spar-modes" role="group" aria-label="Tiers">
        {Array.from({ length: LEAGUE_TIERS }, (_, i) => i + 1).map((t) => {
          const open = t <= prog.tier;
          return (
            <button
              key={t}
              type="button"
              class="spar-mode notch"
              aria-pressed={t === shown}
              disabled={!open}
              aria-label={open ? tierName(t) : `${tierName(t)}, locked`}
              onClick={() => {
                sfx.play('tap');
                onPick({ mode: 'league', tier: t, index: null });
              }}
            >
              <strong>{t}</strong>
              <span>{!open ? 'Locked' : t < prog.tier || prog.champion ? 'Cleared' : 'Now'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Practice partners or rivals to pick from. */
function OpponentList({ c, petId, pick, partner, onPick }: { c: CoopState; petId: PetId; pick: Pick; partner: boolean; onPick: (p: Pick) => void }) {
  const t = now();
  if (pick.mode === 'friend') return <p class="hint">Lock your plan, then swap codes with your friend.</p>;
  if (pick.mode === 'partner') return <p class="hint">{partner ? 'Same Sparring partner as last time. No ribbons.' : `A new Sparring partner, close to ${c.pets[petId]?.pet.name ?? 'your pet'}'s strength. No ribbons.`}</p>;
  if (pick.mode === 'league') return <LeaguePanel c={c} petId={petId} pick={pick} onPick={onPick} />;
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
              onPick({ mode: pick.mode as 'practice' | 'rival', id: r.id });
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
  // A friend lock survives reloads and trips to other screens until it is used, dropped or 30 minutes old.
  const [phase, setPhase] = useState<Phase>(() => {
    const saved = loadLockedSpar(c, now());
    return saved && saved.petId === petId ? { step: 'locked', mine: saved.payload, code: saved.code } : { step: 'plan' };
  });
  // The Sparring partner you are fighting: a rematch reuses the same pet (with a fresh plan seed).
  const [partner, setPartner] = useState<Pet | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const applying = useRef(false); // true from round 3 until applySpar returns: a second finish never starts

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
      const code = encodeSparCode(mine);
      saveLockedSpar({ code, petId, lockedAt: now() });
      sfx.play('tap');
      setMessage(null);
      setPhase({ step: 'locked', mine, code });
    } catch {
      fail({ text: CANT_SPAR });
    }
  };

  const fightFriend = async (raw: string, mine: SparPayload, myCode: string): Promise<void> => {
    if (busy) return;
    const link = extractLink(raw);
    if (!link) return fail({ text: NOT_A_LINK });
    const checked = checkFriendCode(c, link.code, mine.nonce);
    if (!checked.ok) return fail(friendCodeText(checked.error));
    setBusy(true);
    const r = await runSpar((s, env) =>
      applySpar(s, { mode: 'friend', mine, theirs: checked.payload, theirCode: link.code, lockedNonce: mine.nonce }, env),
    );
    setBusy(false);
    if (!r.ok) return fail(sparErrorText(pet.name, r.error));
    clearLockedSpar();
    setMessage(null);
    setPhase({ step: 'fight', fight: r.fight, shown: { code: myCode, friend: checked.payload.senderCoopName } });
  };

  const fightSolo = async (): Promise<void> => {
    if (busy || pick.mode === 'friend') return;
    const id = pick.mode === 'practice' || pick.mode === 'rival' ? pick.id : null;
    if (pick.mode === 'league' || pick.mode === 'partner' || !id) return;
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

  /** League and Sparring partner: nothing is applied until all three moves are picked. */
  const startLiveFight = (): void => {
    if (busy || pick.mode === 'friend' || pick.mode === 'practice' || pick.mode === 'rival') return;
    const leagueIndex = pick.mode === 'league' ? pick.index : null;
    if (pick.mode === 'league' && leagueIndex === null) return;
    const check = canSpar(c, petId, now());
    if (!check.ok) return fail({ text: refusalText(pet.name, check.reason) });
    try {
      const env = gameEnv();
      const mine = makeSparPayload(c, petId, plan, env);
      const theirs =
        pick.mode === 'league'
          ? leaguePayload(leagueIndex!, env)
          : partner
            ? opponentPayload({ pet: partner, senderCoopId: LEAGUE_COOP_ID, senderCoopName: 'Sparring partner' }, env)
            : partnerPayload(mine.pet, env);
      sfx.play('tap');
      setMessage(null);
      setPhase({ step: 'live', live: startLive(mine, theirs), mode: pick.mode, leagueIndex });
    } catch {
      fail({ text: CANT_SPAR });
    }
  };

  /** Round 3 has played: apply the fight once, then play out its finale and show the result. */
  const finishLive = async (p: Extract<Phase, { step: 'live' }>, mine: SparPayload): Promise<void> => {
    if (applying.current) return;
    applying.current = true;
    setBusy(true);
    const { mode, leagueIndex } = p;
    const theirs = p.live.theirs;
    const r = await runSpar((s, env) => {
      try {
        return mode === 'league' ? applySpar(s, { mode, mine, theirs, leagueIndex: leagueIndex! }, env) : applySpar(s, { mode, mine, theirs }, env);
      } catch {
        return { ok: false, error: 'cannot-spar' };
      }
    });
    applying.current = false;
    setBusy(false);
    if (!r.ok) {
      fail(sparErrorText(pet.name, r.error));
      setPhase({ step: 'plan' });
      return;
    }
    setMessage(null);
    if (mode === 'partner') setPartner(theirs.pet);
    // A tier-up or crown changes the ladder: show the pet's own tier again after the fight.
    if (r.fight.outcome.league?.tierUp != null || r.fight.outcome.league?.champion) setPick({ mode: 'league', tier: null, index: null });
    const lg = r.fight.outcome.league;
    const against = leagueIndex === null ? undefined : LEAGUE[leagueIndex]?.pet.name;
    const fight = lg && against ? { ...r.fight, outcome: { ...r.fight.outcome, league: { ...lg, against } } } : r.fight;
    // The three rounds were played live; the finale and the winner are what is left to see.
    setPhase({ step: 'fight', fight, from: Math.max(0, fight.result.log.findIndex((b) => b.round === 0)) });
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
    body = <SparFight result={phase.fight.result} mySide={phase.fight.mySide} from={phase.from} onDone={() => setPhase({ ...phase, step: 'result' })} />;
  } else if (phase.step === 'live') {
    body = <LiveSpar key={phase.live.mine.nonce} live={phase.live} onComplete={(mine) => void finishLive(phase, mine)} onLeave={() => { sfx.play('tap'); setPhase({ step: 'plan' }); }} />;
  } else if (phase.step === 'result') {
    body = (
      <SparResultCard {...phase.fight} onRematch={rematch} onDone={done}>
        {phase.shown && (
          <SparCodePanel code={phase.shown.code}>
            <p>{lockedCodeHint(phase.shown.friend)}</p>
          </SparCodePanel>
        )}
      </SparResultCard>
    );
  } else if (phase.step === 'locked') {
    body = (
      <>
        <PlanPicker pet={pet} plan={phase.mine.plan} />
        <SparCodePanel code={phase.code}>
          <p>Show this to your friend, then scan theirs.</p>
        </SparCodePanel>
        <FriendCodeInput onCode={(raw) => void fightFriend(raw, phase.mine, phase.code)} />
        <MessageLine message={message} />
        <PixelButton
          variant="plain"
          onClick={() => {
            clearLockedSpar();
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
        {pick.mode !== 'league' && pick.mode !== 'partner' && <PlanPicker pet={pet} plan={plan} onChange={setPlan} />}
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
                  if (pick.mode === m.mode) return;
                  if (m.mode !== 'partner') setPartner(null);
                  setPick(m.mode === 'league' ? { mode: 'league', tier: null, index: null } : m.mode === 'friend' ? { mode: 'friend' } : m.mode === 'partner' ? { mode: 'partner' } : { mode: m.mode, id: null });
                }}
              >
                <strong>{m.title}</strong>
                <span>{m.blurb}</span>
              </button>
            ))}
          </div>
          <OpponentList c={c} petId={petId} pick={pick} partner={partner !== null} onPick={setPick} />
          {!ready.ok && <p class="hint">{refusalText(pet.name, ready.reason)}</p>}
          {!ready.ok && <KitchenLink text={refusalText(pet.name, ready.reason)} />}
          {pick.mode === 'friend' ? (
            <PixelButton disabled={!ready.ok} onClick={lock}>
              Lock plan
            </PixelButton>
          ) : (
            <PixelButton disabled={!ready.ok || busy || (pick.mode === 'league' ? !leagueChoiceShown(pick, progressOf(stored.life).tier) : pick.mode !== 'partner' && !pick.id)} onClick={() => (pick.mode === 'league' || pick.mode === 'partner' ? startLiveFight() : void fightSolo())}>
              {pick.mode === 'league' || pick.mode === 'partner' ? 'Start fight' : 'Start spar'}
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
      {phase.step !== 'fight' && phase.step !== 'live' && (
        <a href={`#/pet/${petId}`}>Back to {pet.name}</a>
      )}
      <NavBar current="spar" />
    </main>
  );
}
