import { useState } from 'preact/hooks';
import { KitchenLink } from '../components/KitchenLink';
import { sfx } from '../../audio/sfx';
import { canExplore, startExpedition } from '../../core/expeditionOps';
import type { CoopState, Pet } from '../../core/types';
import { FEARS, PLACES, PLACE_TUNING, getSpecies } from '../../data';
import type { PlaceDef } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { durationText, exploreRefusalText } from '../questText';
import { navigate } from '../router';
import { now, runOp } from '../state';

const fearName = (key: string): string => FEARS.find((f) => f.key === key)?.name ?? key;

/** One destination: its icon, trip length, eggs, hazards and the Go button. */
function PlaceCard({ place, pet, blocked, onGo }: { place: PlaceDef; pet: Pet; blocked: boolean; onGo: () => void }) {
  const tuning = PLACE_TUNING[place.key];
  const eggs = tuning.eggs.map(([id]) => getSpecies(id)?.name ?? 'Mystery').join(', ');
  const petFear = FEARS.find((f) => f.id === pet.genes.fear);
  const scared = petFear && place.hazards.includes(petFear.key) ? ` (${pet.name} is scared of ${petFear.name}!)` : '';
  return (
    <section class="panel notch quest-place" aria-labelledby={`place-${place.id}`}>
      <div class="quest-place-head">
        <PixelCanvas
          width={48}
          height={48}
          label={place.name}
          class="place-icon"
          draw={(ctx) => drawExpeditionIcon(ctx, place.key, 0, 0, 3)}
        />
        <div>
          <h3 id={`place-${place.id}`}>{place.name}</h3>
          <p class="sub">{durationText(tuning.durationMs)}</p>
        </div>
      </div>
      <p>Eggs: {eggs}</p>
      <p class={scared ? 'scared' : undefined}>
        Watch out for: {place.hazards.map(fearName).join(', ')}
        {scared}
      </p>
      <PixelButton disabled={blocked} aria-describedby={blocked ? 'quest-why' : undefined} onClick={onGo}>
        Go to {place.name}
      </PixelButton>
    </section>
  );
}

function QuestView({ c, pet }: { c: CoopState; pet: Pet }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const check = canExplore(c, pet.id, now());
  // Every refusal is about the pet, not the place, so one line under the heading covers all four cards.
  const refusal = check.ok ? null : exploreRefusalText(pet.name, check.reason);
  const go = async (placeId: number): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await runOp((s, env) => startExpedition(s, pet.id, placeId, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(exploreRefusalText(pet.name, r.error));
      return;
    }
    sfx.play('depart');
    navigate(`#/pet/${pet.id}`);
  };
  return (
    <>
      <header class="screen-head">
        <h2>Where should {pet.name} go?</h2>
      </header>
      {refusal && (
        <p class="hint" id="quest-why">
          {refusal}
        </p>
      )}
      <KitchenLink text={refusal} />
      {error && <p role="alert">{error}</p>}
      <KitchenLink text={error} />
      {PLACES.map((p) => (
        <PlaceCard key={p.id} place={p} pet={pet} blocked={refusal !== null} onGo={() => void go(p.id)} />
      ))}
      <a href={`#/pet/${pet.id}`}>Back to {pet.name}</a>
    </>
  );
}

/** Pick where a pet goes exploring. */
export function QuestScreen({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  return (
    <main class="screen">
      {entry ? (
        <QuestView c={c} pet={entry.pet} />
      ) : (
        <>
          <p>That pet isn't here.</p>
          <a href="#/">Back to the coop</a>
        </>
      )}
      <NavBar current="quest" />
    </main>
  );
}
