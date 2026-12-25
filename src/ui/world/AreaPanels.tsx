// The Meadow's and the Old Orchard's panels (v0.21.0): a resting pet, a pet on an Orchard trip, a fruit tree and the
// festival stall.
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { VISIT_BITS, meadowVisit, visitsToday } from '../../core/bondOps';
import type { VisitAction } from '../../core/bondOps';
import { coopCount, movePet } from '../../core/coop';
import { festivalNow } from '../../core/festival';
import type { CoopState, PetEntry } from '../../core/types';
import { shakeTree, treeReadyAt } from '../../core/worldGather';
import { ORCHARD_PLACE_ID, TUNING, getSpecies } from '../../data';
import { AREAS } from '../../world/area';
import { FETCH_MS, planFetch } from '../../world/fetch';
import { tileAt } from '../../world/grid';
import { AwayPanel } from '../components/AwayPanel';
import { FestivalDetails } from '../components/FestivalDetails';
import { PixelButton } from '../components/PixelButton';
import { endsText, THIS_WEEKS } from '../festivalText';
import { navigate } from '../router';
import { now, runOp } from '../state';
import { useClock } from '../useClock';
import { MORE, SHAKE, TREE, TREE_READY, treeBareText } from '../worldText';
import { Spot } from './GatherPanels';
import { WorldPanelFrame } from './WorldPanels';
import { fetching, keeper, panel, petPose, startFetch, worldReduced } from './worldState';

/** The Meadow screen's visits (v0.7.0), with their lines. */
const VISITS: { action: VisitAction; label: string; line: string; sound: 'love' | 'play' }[] = [
  { action: 'pat', label: 'Pat', line: '{name} leans into the pat.', sound: 'love' },
  { action: 'brush', label: 'Brush', line: '{name} shines like new.', sound: 'love' },
  { action: 'ball', label: 'Toss a ball', line: '{name} chases the ball.', sound: 'play' },
];

const REFUSED = "That didn't work. Try again.";
const fullText = (): string => `Your coop is full (${TUNING.coopSlots}/${TUNING.coopSlots})`;

/** A pet resting in the Meadow. */
export const inMeadow = (e: PetEntry | undefined): e is PetEntry => e !== undefined && e.life.place === 'meadow';

/** A coop pet on a trip to the Old Orchard: it roams the Orchard until it is back. */
export const onOrchardTrip = (e: PetEntry | undefined): e is PetEntry =>
  e !== undefined && e.life.place === 'coop' && e.life.away?.placeId === ORCHARD_PLACE_ID;

/**
 * A Meadow pet: its name and species, today's visits (each done once a day, then "· done today"), and Bring to Coop
 * (off while the coop is full). Toss a ball also plays the fetch on the Meadow grid, unless motion is reduced. Each
 * visit's line goes in the status line, and focus moves there, as the visit button just used is now off.
 */
export function MeadowPetPanel({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  // `n` counts visits, so focus moves to the line after each one, even when its text repeats.
  const [said, setSaid] = useState({ text: '', n: 0 });
  const saidRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said.n > 0) saidRef.current?.focus();
  }, [said.n]);
  if (!inMeadow(entry)) return null;
  const { pet } = entry;
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  const full = coopCount(c) >= TUNING.coopSlots;
  const seen = visitsToday(entry, now());
  const tell = (text: string): void => setSaid((s) => ({ text, n: s.n + 1 }));

  const fetch = (): void => {
    const t = now();
    const live = fetching.peek();
    if (worldReduced(c) || (live && t < live.startAt + FETCH_MS)) return;
    const m = AREAS.meadow;
    const k = keeper.peek();
    startFetch(planFetch(m.grid, m.roam, id, pet.seed, petPose(entry, t, false, 'meadow'), k.pos, tileAt(k.pos), t, entry.life.sleeping));
  };

  const visit = async (v: (typeof VISITS)[number]): Promise<void> => {
    const r = await runOp((s, env) => meadowVisit(s, id, v.action, env));
    if (!r.ok) {
      sfx.play('error');
      tell(REFUSED);
      return;
    }
    sfx.play(v.sound);
    tell(v.line.replace('{name}', pet.name));
    if (v.action === 'ball') fetch();
  };

  const bring = async (): Promise<void> => {
    const r = await runOp((s, env) => movePet(s, id, 'coop', env));
    if (!r.ok) {
      sfx.play('error');
      tell(r.error === 'coop-full' ? fullText() : REFUSED);
      return;
    }
    sfx.play('tap');
    panel.value = null;
  };

  return (
    <WorldPanelFrame title={pet.name}>
      <p class="sub">{species}</p>
      <div class="actions three" role="group" aria-label={`Visit ${pet.name}`}>
        {VISITS.map((v) => {
          const done = (seen & VISIT_BITS[v.action]) !== 0;
          return (
            <PixelButton key={v.action} variant="plain" disabled={done} onClick={() => void visit(v)}>
              {done ? `${v.label} · done today` : v.label}
            </PixelButton>
          );
        })}
      </div>
      {/* Always rendered, so each line is announced when it is filled in. */}
      <p class={said.text ? 'hint' : 'visually-hidden'} role="status" aria-live="polite" tabIndex={-1} ref={saidRef}>
        {said.text}
      </p>
      {full && <p class="hint">{fullText()}</p>}
      <PixelButton variant="plain" disabled={full} onClick={() => void bring()}>
        Bring to Coop
      </PixelButton>
    </WorldPanelFrame>
  );
}

/**
 * A pet on an Old Orchard trip: its trip (where, when it is back, a waiting choice's needs-you link, the trip so far)
 * and More. No care, and no early return.
 */
export function TripPetPanel({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  if (!onOrchardTrip(entry)) return null;
  const { pet, life } = entry;
  return (
    <WorldPanelFrame title={pet.name}>
      {/* AwayPanel's needs-you link is the news strip's: the same words, to the same Quest screen. */}
      <AwayPanel petId={id} name={pet.name} trip={life.away!} />
      <PixelButton
        variant="plain"
        onClick={() => {
          sfx.play('tap');
          navigate(`#/pet/${id}`);
        }}
      >
        {MORE}
      </PixelButton>
    </WorldPanelFrame>
  );
}

/** A fruit tree: Shake while it has fruit, else when it grows back. */
export function TreePanel({ c, slot }: { c: CoopState; slot: number }) {
  const readyAt = treeReadyAt(c, slot);
  const t = Math.max(useClock(readyAt > now() ? readyAt : Infinity), now());
  const ready = readyAt <= t;
  return (
    <Spot
      title={TREE}
      line={ready ? TREE_READY : treeBareText(readyAt - t)}
      action={ready ? { label: SHAKE, op: shakeTree } : undefined}
      slot={slot}
    />
  );
}

/** The festival stall: this week's festival, as the festival screen showed it. */
export function StallPanel({ c }: { c: CoopState }) {
  const f = festivalNow(c, now());
  return (
    <WorldPanelFrame title={f.def.name}>
      <p class="sub">
        {THIS_WEEKS} · {endsText(f.daysLeft)}
      </p>
      <FestivalDetails c={c} />
    </WorldPanelFrame>
  );
}
