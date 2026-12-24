import { useMemo, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { canExplore, startTeamTrip } from '../../core/expeditionOps';
import { seasonNow } from '../../core/season';
import { decodeGiftOrTeam } from '../../core/sharecode';
import type { TeamPayload } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { PLACES } from '../../data';
import { NavBar } from '../components/NavBar';
import { PetPreviewCard } from '../components/PetPreviewCard';
import { WrongScreenNotice } from '../components/sparParts';
import { UpdateButton } from '../components/UpdateButton';
import { BROKEN_GIFT, giftOrTeamNotice } from '../giftText';
import { exploreRefusalText } from '../questText';
import { navigate } from '../router';
import { now, onboarding, runOp } from '../state';
import { PlaceCard } from './QuestScreen';

export const OWN_PET = "That's your own pet!";
export const USED_TEAM = "You've already been on a trip with this code.";
export const NEWER_TEAM = 'This team trip needs a newer Critter Coop.';
export const NOT_TEAM = "That's not a team trip code.";

function teamError(name: string, e: string): string {
  if (e === 'own-pet') return OWN_PET;
  if (e === 'used-code') return USED_TEAM;
  if (e === 'unknown-content') return NEWER_TEAM;
  return exploreRefusalText(name, e);
}

function StartTeam({ payload, c }: { payload: TeamPayload; c: CoopState }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const friend = payload.pet.name;
  const mine = chosen ? c.pets[chosen]?.pet : undefined;
  const go = async (placeId: number): Promise<void> => {
    if (busy || !mine) return;
    setBusy(true);
    setError(null);
    const r = await runOp((s, env) => startTeamTrip(s, mine.id, placeId, payload, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(teamError(mine.name, r.error));
      return;
    }
    sfx.play('depart');
    navigate(`#/pet/${mine.id}`);
  };
  return (
    <div class="stack">
      <PetPreviewCard pet={payload.pet} kind="team" fromCoop={payload.senderCoopName} />
      <h3>Who goes with {friend}?</h3>
      {Object.keys(c.pets).length === 0 && <p>You need a pet at home to go on a team trip.</p>}
      <div class="stack">
        {Object.values(c.pets).map(({ pet }) => {
          const check = canExplore(c, pet.id, now());
          const why = check.ok ? null : exploreRefusalText(pet.name, check.reason);
          return (
            <button
              key={pet.id}
              type="button"
              class="choice notch"
              disabled={!check.ok}
              aria-pressed={chosen === pet.id}
              onClick={() => {
                sfx.play('tap');
                setChosen(pet.id);
                setError(null);
              }}
            >
              <strong>{pet.name}</strong>
              {why && <span>{why}</span>}
            </button>
          );
        })}
      </div>
      {error && <p role="alert">{error}</p>}
      {mine ? (
        PLACES.map((p) => <PlaceCard key={p.id} place={p} pet={mine} blocked={busy} season={seasonNow(c.settings, now())} onGo={() => void go(p.id)} />)
      ) : (
        <p class="hint">Pick one of your pets to choose a place.</p>
      )}
    </div>
  );
}

/** `#/team/<code>`: a friend's pet offers to come along on a trip, opened from a tapped link or the camera. */
export function TeamLinkScreen({ code, c }: { code: string; c: CoopState | null }) {
  const decoded = useMemo(() => decodeGiftOrTeam(code), [code]);
  const ready = c !== null && !onboarding.value;
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Team trip</h2>
      </header>
      {!ready ? (
        <p>Start your coop first, then open this link again.</p>
      ) : decoded.ok ? (
        decoded.kind === 'team' ? (
          <StartTeam key={code} payload={decoded.payload} c={c} />
        ) : (
          <WrongScreenNotice {...giftOrTeamNotice('gift', code)} />
        )
      ) : decoded.error === 'corrupt' ? (
        <p role="alert">{BROKEN_GIFT}</p>
      ) : decoded.error === 'newer-version' || decoded.error === 'unknown-content' ? (
        <div class="stack">
          <p role="alert">{NEWER_TEAM}</p>
          <UpdateButton />
        </div>
      ) : (
        <p role="alert">{NOT_TEAM}</p>
      )}
      {ready && <NavBar current="teamCode" />}
    </main>
  );
}
