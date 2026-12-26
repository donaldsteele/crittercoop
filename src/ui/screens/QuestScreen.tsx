import { useEffect, useRef, useState } from 'preact/hooks';
import { KitchenLink } from '../components/KitchenLink';
import { sfx } from '../../audio/sfx';
import { canExplore, chooseEncounter, startExpedition } from '../../core/expeditionOps';
import { openEncounter } from '../../core/expeditionPlan';
import { seasonNow } from '../../core/season';
import type { Choice, CoopState, Expedition, Pet } from '../../core/types';
import { FEARS, FOODS, PLACES, PLACE_TUNING, fillStory, getDish, getEncounterPrompt, getSpecies } from '../../data';
import type { PlaceDef, SeasonDef } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { CHOICE_LABELS, choiceErrorText, choiceOrder, comfortLabel, decidesInText, durationText, exploreRefusalText } from '../questText';
import { navigate } from '../router';
import { inSeasonText } from '../seasonText';
import { now, runOp } from '../state';
import { useClock } from '../useClock';

const fearName = (key: string): string => FEARS.find((f) => f.key === key)?.name ?? key;

/** One destination: its icon, trip length, eggs, hazards and the Go button. */
export function PlaceCard({ place, pet, blocked, season, onGo }: { place: PlaceDef; pet: Pet; blocked: boolean; season: SeasonDef; onGo: () => void }) {
  const tuning = PLACE_TUNING[place.key];
  const eggs = tuning.eggs.map(([id]) => getSpecies(id)?.name ?? 'Mystery').join(', ');
  const petFear = FEARS.find((f) => f.id === pet.genes.fear);
  const scared = petFear && place.hazards.includes(petFear.key) ? ` (${pet.name} is scared of ${petFear.name}!)` : '';
  return (
    <section class="panel notch quest-place" aria-labelledby={`place-${place.id}`}>
      <div class="quest-place-head">
        <PixelCanvas
          soft
          width={48}
          height={48}
          label={place.name}
          class="place-icon"
          draw={(ctx) => drawExpeditionIcon(ctx, place.key, 0, 0, 3)}
        />
        <div>
          <h3 id={`place-${place.id}`}>{place.name}</h3>
          <p class="sub">{durationText(tuning.durationMs)}</p>
          {tuning.seasonWeight !== undefined && <p class="sub">{inSeasonText(FOODS.find((f) => f.id === season.food)?.name ?? season.name)}</p>}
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

/** The pet's open encounter: what is happening, the choices (in a seeded order) and the time left. */
function EncounterPanel({ pet, trip, index, t, treats, onChoose, busy }: {
  pet: Pet; trip: Expedition; index: number; t: number; treats: Record<number, number>; onChoose: (c: Choice) => void; busy: boolean;
}) {
  const [tossing, setTossing] = useState(false);
  const enc = trip.encounters![index]!;
  const stocked = Object.entries(treats).filter(([id, n]) => n > 0 && getDish(Number(id))).map(([id, n]) => ({ dish: getDish(Number(id))!, n }));
  const prompt = fillStory(getEncounterPrompt(enc.encId) ?? '{name} needs a hand!', { name: pet.name });
  const slot = {
    stat0: () => (
      <PixelButton key="stat0" disabled={busy} onClick={() => onChoose({ kind: 'stat', stat: enc.options[0] })}>
        {CHOICE_LABELS[enc.options[0]]}
      </PixelButton>
    ),
    stat1: () => (
      <PixelButton key="stat1" disabled={busy} onClick={() => onChoose({ kind: 'stat', stat: enc.options[1] })}>
        {CHOICE_LABELS[enc.options[1]]}
      </PixelButton>
    ),
    treat: () => (
      <PixelButton key="treat" disabled={busy} aria-expanded={tossing} onClick={() => setTossing(!tossing)}>
        Toss a treat
      </PixelButton>
    ),
  };
  return (
    <section class="panel notch quest-encounter stack" aria-label={`${pet.name}'s encounter`}>
      <p>
        <strong>{prompt}</strong>
      </p>
      <div class="quest-choices">
        {enc.fear ? (
          <PixelButton disabled={busy} onClick={() => onChoose({ kind: 'comfort' })}>
            {comfortLabel(pet.name)}
          </PixelButton>
        ) : (
          choiceOrder(trip.seed, index)
            .filter((k) => k !== 'treat' || stocked.length > 0)
            .map((k) => slot[k]())
        )}
      </div>
      {tossing && !enc.fear && (
        <ul class="quest-treats" aria-label="Treats in stock">
          {stocked.map(({ dish, n }) => (
            <li key={dish.id}>
              <PixelButton disabled={busy} onClick={() => onChoose({ kind: 'treat', dishId: dish.id })}>
                {`${dish.name} ×${n}`}
              </PixelButton>
            </li>
          ))}
        </ul>
      )}
      <p class="sub" data-testid="decides-in">{decidesInText(pet.name, trip.startedAt + enc.closesAt - t)}</p>
    </section>
  );
}

function QuestView({ c, pet }: { c: CoopState; pet: Pet }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The result of the last choice, and the encounter it was for. */
  const [outcome, setOutcome] = useState<{ index: number; text: string } | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);
  const trip = c.pets[pet.id]?.life.away;
  const t = useClock(trip?.endsAt ?? Infinity);
  const open = trip ? openEncounter(trip, t) : undefined;
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);
  // A new encounter opening clears the last result and any error, so neither sits above the next choice.
  useEffect(() => {
    if (open === undefined) return;
    setOutcome((o) => (o && o.index !== open ? null : o));
    setError(null);
  }, [open]);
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
  const choose = async (index: number, choice: Choice): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await runOp((s, env) => chooseEncounter(s, pet.id, index, choice, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(choiceErrorText(pet.name, r.error));
      return;
    }
    sfx.play('tap');
    const decided = r.coop.pets[pet.id]?.life.away;
    const at = decided?.encounters?.[index]?.at;
    const text = decided?.steps.find((st) => st.at === at)?.text;
    setOutcome(text ? { index, text } : null);
  };
  return (
    <>
      {/* Always rendered, so the line is announced once when an encounter opens. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {open !== undefined ? `${pet.name} needs you` : ''}
      </p>
      {trip && open !== undefined && (
        <EncounterPanel
          key={open}
          pet={pet} trip={trip} index={open} t={t} treats={c.treats ?? {}} busy={busy}
          onChoose={(choice) => void choose(open, choice)}
        />
      )}
      {outcome && (
        <p class="reward notch" role="status" tabIndex={-1} ref={outcomeRef}>
          {outcome.text}
        </p>
      )}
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
        <PlaceCard key={p.id} place={p} pet={pet} blocked={refusal !== null} season={seasonNow(c.settings, now())} onGo={() => void go(p.id)} />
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
