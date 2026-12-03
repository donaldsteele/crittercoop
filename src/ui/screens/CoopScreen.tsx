import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import type { CoopEvent } from '../../core/coop';
import type { CoopState } from '../../core/types';
import { FOODS, TUNING } from '../../data';
import { Banner } from '../components/Banner';
import { NavBar } from '../components/NavBar';
import { Scene } from '../components/Scene';
import { SoundToggle } from '../components/SoundToggle';
import { navigate } from '../router';
import { lastEvents, now, runTick } from '../state';
import { countdown } from './Onboarding';

const TOAST_MS = 5000;
/** The last event batch shown, so returning to the Coop doesn't repeat a toast. */
let shownEvents: CoopEvent[] | null = null;

function eventText(e: CoopEvent, c: CoopState): string {
  if (e.type === 'treat') return `A treat arrived: ${FOODS.find((f) => f.id === e.foodId)?.name ?? 'a snack'}!`;
  const name = c.pets[e.petId]?.pet.name ?? 'A pet';
  // Placeholder copy for the M2 events; Task 8 writes the final lines.
  if (e.type === 'returned') return e.kind === 'search' ? `${name} is home again!` : `${name} is back from a trip!`;
  if (e.type === 'ran-away') return `${name} ran away!`;
  return e.place === 'meadow' ? `${name} hatched! The coop is full, so they're resting in the Meadow.` : `${name} hatched!`;
}

/** A short-lived message for new `hatched` and `treat` events, with a sound. */
function useToast(c: CoopState): string | null {
  const events = lastEvents.value;
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (events === shownEvents || events.length === 0) return;
    shownEvents = events;
    setMessage(events.map((e) => eventText(e, c)).join(' '));
    sfx.play(events.some((e) => e.type === 'hatched') ? 'hatch' : 'feed');
  }, [events]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);
  return message;
}

/** Ticks every second for egg countdowns, and runs a game tick as soon as an egg is due. */
function useClock(c: CoopState): number {
  const [t, setT] = useState(now);
  const nextHatch = Math.min(...c.eggs.map((e) => (e.incubating && e.hatchAt !== undefined ? e.hatchAt : Infinity)));
  useEffect(() => {
    if (nextHatch === Infinity) return;
    const timer = setInterval(() => {
      const n = now();
      setT(n);
      if (n >= nextHatch) void runTick();
    }, 1000);
    return () => clearInterval(timer);
  }, [nextHatch]);
  return t;
}

/** Home: the coop scene with its wandering pets and incubating eggs. */
export function CoopScreen({ c }: { c: CoopState }) {
  const toast = useToast(c);
  const t = useClock(c);
  const pets = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const incubating = c.eggs.filter((e) => e.incubating);
  const waiting = c.eggs.length - incubating.length;
  const needsBackup = Object.keys(c.pets).length > 0 && now() - (c.settings.lastBackupAt ?? c.createdAt) > TUNING.backupNudgeMs;
  const open = (id: string): void => {
    sfx.play('tap');
    navigate(`#/pet/${id}`);
  };
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>{c.coopName}</h2>
          <p class="sub">
            {pets.length}/{TUNING.coopSlots} pets
          </p>
        </div>
        <SoundToggle muted={c.settings.muted} />
      </header>
      {needsBackup && (
        <Banner>
          Time to back up your coop! <a href="#/settings">Open Settings</a>
        </Banner>
      )}
      {toast && (
        <p class="toast notch" role="status">
          {toast}
        </p>
      )}
      <div class="panel notch scene-panel">
        <Scene pets={pets.slice(0, TUNING.coopSlots)} eggs={incubating} onPet={open} />
      </div>
      {(incubating.length > 0 || waiting > 0) && (
        <div class="egg-status">
          {incubating.map((e) => (
            <p key={e.id}>Egg hatches in {countdown((e.hatchAt ?? t) - t)}</p>
          ))}
          {waiting > 0 && (
            <span class="badge notch">
              Basket: {waiting} {waiting === 1 ? 'egg' : 'eggs'}
            </span>
          )}
        </div>
      )}
      {pets.length > 0 ? (
        <div class="pet-chips">
          {pets.map((e) => (
            <button key={e.pet.id} type="button" class="pet-chip notch" onClick={() => open(e.pet.id)}>
              {e.pet.name}
            </button>
          ))}
        </div>
      ) : (
        <p class="hint">No pets in the coop right now. Bring some back from the Meadow.</p>
      )}
      <NavBar current="home" />
    </main>
  );
}
