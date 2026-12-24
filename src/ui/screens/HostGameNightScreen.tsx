import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { canJoin } from '../../core/gameNightOps';
import { advance } from '../../core/needs';
import { decodeAnyCode, decodeGiftOrTeam, encodeEntryCode, extractLink } from '../../core/sharecode';
import { MAX_ENTRANTS, MIN_ENTRANTS, addEntrant, champion, newTournament, nextMatch, removeEntrant, startBracket } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import type { CoopState, PetId } from '../../core/types';
import { Bracket } from '../components/Bracket';
import { ChampionPanel } from '../components/ChampionPanel';
import { CodeInput } from '../components/CodeInput';
import { DuoSparView } from '../components/DuoSparView';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { MessageLine, WrongScreenNotice } from '../components/sparParts';
import type { Message } from '../components/sparParts';
import { CANT_ENTER, NOT_A_LINK, SPAR_NOT_ENTRY, STALE_TOURNAMENT, addRefusalText } from '../gameNightText';
import { giftOrTeamNotice } from '../giftText';
import { navigate } from '../router';
import { refusalText } from '../sparText';
import { gameEnv, now } from '../state';
import { clearTournament, loadTournament, saveTournament } from '../../store/tournament';

const fresh = (): Tournament => newTournament(gameEnv().randomU32() >>> 0, now());

const isSparCode = (code: string): boolean => {
  const d = decodeAnyCode(code);
  return d.ok && d.kind === 'spar';
};

/** Adding entrants: scan or paste a friend's entry, add your own pets, remove, Start. */
function Setup({ c, t, onSave }: { c: CoopState; t: Tournament; onSave: (t: Tournament) => void }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [wrong, setWrong] = useState<{ kind: 'gift' | 'team'; code: string } | null>(null);
  const fail = (m: Message): void => {
    sfx.play('error');
    setWrong(null);
    setMessage(m);
  };
  const add = (code: string, own: boolean): void => {
    const g = decodeGiftOrTeam(code);
    if (g.ok) {
      sfx.play('error');
      setMessage(null);
      setWrong({ kind: g.kind, code });
      return;
    }
    const r = addEntrant(t, code, own);
    if (!r.ok) return fail(r.reason === 'not-entry' && isSparCode(code) ? { text: SPAR_NOT_ENTRY } : addRefusalText(r.reason));
    sfx.play('tap');
    setMessage(null);
    setWrong(null);
    onSave(r.t);
  };
  const addLink = (raw: string): void => {
    const link = extractLink(raw);
    if (!link) return fail({ text: NOT_A_LINK });
    add(link.code, false);
  };
  const addMine = (petId: PetId): void => {
    const entry = c.pets[petId];
    const ok = canJoin(c, petId, now());
    if (!entry || !ok.ok) return fail({ text: refusalText(entry?.pet.name ?? '', ok.ok ? 'no-pet' : ok.reason) });
    let code: string;
    try {
      code = encodeEntryCode({ pet: advance(entry, now()).pet, senderCoopId: c.coopId, senderCoopName: c.coopName, nonce: gameEnv().randomU32() >>> 0 });
    } catch {
      return fail({ text: CANT_ENTER });
    }
    add(code, true);
  };
  const isIn = (petId: PetId): boolean => t.entrants.some((e) => e.coopId === c.coopId && e.petId === petId);
  const t0 = now();
  return (
    <>
      <CodeInput onCode={addLink} scanLabel="Scan a friend's pet" submitLabel="Add from link" pasteId="entry-paste" />
      <section class="panel notch stack" aria-label="Add one of mine">
        <h3>Add one of mine</h3>
        <ul class="opponents">
          {Object.values(c.pets).map((e) => {
            const ok = canJoin(c, e.pet.id, t0);
            const joined = isIn(e.pet.id);
            return (
              <li key={e.pet.id}>
                <button type="button" class="opponent notch" disabled={!ok.ok || joined} onClick={() => addMine(e.pet.id)}>
                  <strong>{e.pet.name}</strong>
                  <span>{joined ? 'In the bracket' : ok.ok ? 'Ready' : refusalText(e.pet.name, ok.reason)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <MessageLine message={message} />
      {wrong && <WrongScreenNotice {...giftOrTeamNotice(wrong.kind, wrong.code)} />}
      <section class="panel notch stack" aria-label="Entrants">
        <h3>
          In the bracket ({t.entrants.length}/{MAX_ENTRANTS})
        </h3>
        {t.entrants.length === 0 ? (
          <p class="hint">No pets yet. Scan a friend's entry or add one of yours.</p>
        ) : (
          <ul class="entrants">
            {t.entrants.map((e, i) => (
              <li key={`${e.coopId}-${e.petId}`} class="entrant">
                <span>
                  <strong>{e.name}</strong> · {e.coopName}
                </span>
                <PixelButton
                  variant="plain"
                  aria-label={`Remove ${e.name}`}
                  onClick={() => {
                    sfx.play('tap');
                    setMessage(null);
                    onSave(removeEntrant(t, i));
                  }}
                >
                  Remove
                </PixelButton>
              </li>
            ))}
          </ul>
        )}
        <PixelButton
          disabled={t.entrants.length < MIN_ENTRANTS}
          onClick={() => {
            sfx.play('tap');
            onSave(startBracket(t, gameEnv().randomU32() >>> 0));
          }}
        >
          Start
        </PixelButton>
      </section>
    </>
  );
}

/** Ending a night that hasn't finished asks first. */
function EndEarly({ onEnd }: { onEnd: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <PixelButton variant="plain" onClick={() => setAsking(true)}>
        End night
      </PixelButton>
    );
  }
  return (
    <div class="confirm stack" role="alertdialog" aria-label="End night">
      <p>End the night? This tournament will be gone.</p>
      <div class="actions two">
        <PixelButton onClick={() => setAsking(false)}>Keep playing</PixelButton>
        <PixelButton variant="plain" onClick={onEnd}>
          End night
        </PixelButton>
      </div>
    </div>
  );
}

/** `#/gamenight/host`: set up the bracket, play its matches on this phone, crown the champion. */
export function HostGameNightScreen({ c }: { c: CoopState }) {
  const [saved] = useState(() => loadTournament(now()));
  const [stale, setStale] = useState(saved?.stale ?? false);
  const [t, setT] = useState<Tournament>(() => saved?.t ?? fresh());

  // A setup with no pets left is nothing to resume.
  const save = (next: Tournament): void => {
    if (next.rounds.length === 0 && next.entrants.length === 0) clearTournament();
    else saveTournament(next);
    setT(next);
  };
  const end = (): void => {
    sfx.play('tap');
    clearTournament();
    navigate('#/gamenight');
  };

  let body;
  if (stale) {
    body = (
      <section class="panel notch stack" role="alertdialog" aria-label="Resume or start over">
        <p>{STALE_TOURNAMENT}</p>
        <div class="actions two">
          <PixelButton
            onClick={() => {
              sfx.play('tap');
              setStale(false);
            }}
          >
            Resume
          </PixelButton>
          <PixelButton
            variant="plain"
            onClick={() => {
              sfx.play('tap');
              clearTournament();
              setT(fresh());
              setStale(false);
            }}
          >
            Start over
          </PixelButton>
        </div>
      </section>
    );
  } else if (t.rounds.length === 0) {
    body = (
      <>
        <Setup c={c} t={t} onSave={save} />
        {t.entrants.length > 0 && <EndEarly onEnd={end} />}
      </>
    );
  } else if (champion(t) !== null) {
    body = <ChampionPanel c={c} t={t} onEnd={end} />;
  } else {
    const m = nextMatch(t)!;
    body = (
      <>
        <DuoSparView key={`${t.nightId}-${m.round}-${m.match}`} t={t} onSave={save} />
        <Bracket t={t} />
        <EndEarly onEnd={end} />
      </>
    );
  }

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Game night</h2>
          <p class="sub">{t.rounds.length === 0 ? 'Host a tournament' : `${t.entrants.length} pets`}</p>
        </div>
      </header>
      {body}
      <a href="#/gamenight">Back to Game night</a>
      <NavBar current="gameNightHost" />
    </main>
  );
}
