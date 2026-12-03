import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import type { SfxName } from '../../audio/sfx';
import type { CoopEvent } from '../../core/coop';
import { petStatus, unseenReports } from '../../core/expeditionOps';
import { timeLeft } from '../../core/expedition';
import type { CoopState } from '../../core/types';
import { FOODS, TUNING } from '../../data';
import { Banner } from '../components/Banner';
import { NavBar } from '../components/NavBar';
import { ReportCard } from '../components/ReportCard';
import { Scene } from '../components/Scene';
import { SoundToggle } from '../components/SoundToggle';
import { driftText } from '../growthText';
import { placeName } from '../questText';
import { navigate } from '../router';
import { lastEvents, now, runTick } from '../state';
import { countdown } from './Onboarding';

const TOAST_MS = 5000;
/** The last event batch shown, so returning to the Coop doesn't repeat a toast. */
let shownEvents: CoopEvent[] | null = null;

function eventText(e: CoopEvent, c: CoopState): string {
  if (e.type === 'treat') return `A treat arrived: ${FOODS.find((f) => f.id === e.foodId)?.name ?? 'a snack'}!`;
  const name = c.pets[e.petId]?.pet.name ?? 'A pet';
  if (e.type === 'returned') {
    if (e.kind === 'search') return `You found ${name}!`;
    const report = c.reports?.find((r) => r.id === e.reportId);
    return `${name} is back from ${report ? placeName(report.placeId) : 'a trip'}!`;
  }
  if (e.type === 'ran-away') return `${name} ran away and left a note.`;
  if (e.type === 'grew') return `${name} grew up!`;
  if (e.type === 'drifted') return driftText(name, e.to);
  if (e.type === 'hatched') {
    return e.place === 'meadow' ? `${name} hatched! The coop is full, so they're resting in the Meadow.` : `${name} hatched!`;
  }
  return e satisfies never;
}

/** One sound for a batch of events: the most notable one wins. */
export function eventSound(events: CoopEvent[]): SfxName {
  const has = (type: CoopEvent['type']): boolean => events.some((e) => e.type === type);
  if (has('hatched')) return 'hatch';
  if (has('grew')) return 'grow';
  if (has('ran-away')) return 'error';
  if (has('returned')) return 'return';
  if (has('drifted')) return 'tap';
  return 'feed';
}

/** A short-lived message for new coop events (hatches, treats, returns, runaways, growing up and drift), with a sound. */
function useToast(c: CoopState): string | null {
  const events = lastEvents.value;
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (events === shownEvents || events.length === 0) return;
    shownEvents = events;
    setMessage(events.map((e) => eventText(e, c)).join(' '));
    sfx.play(eventSound(events));
  }, [events]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);
  return message;
}

/**
 * The current time, ticking every second while something is due (`dueAt` is finite), and a game tick as soon as it
 * is: an egg hatching or a pet coming home.
 */
export function useClock(dueAt: number): number {
  const [t, setT] = useState(now);
  useEffect(() => {
    if (dueAt === Infinity) return;
    const timer = setInterval(() => {
      const n = now();
      setT(n);
      if (n >= dueAt) void runTick();
    }, 1000);
    return () => clearInterval(timer);
  }, [dueAt]);
  return t;
}

/** Home: the coop scene with its wandering pets and incubating eggs. */
export function CoopScreen({ c }: { c: CoopState }) {
  const toast = useToast(c);
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const home = inCoop.filter((e) => petStatus(e) === 'home');
  const notes = inCoop.filter((e) => petStatus(e) === 'ran-away');
  const awayCount = inCoop.filter((e) => e.life.away !== undefined).length;
  const incubating = c.eggs.filter((e) => e.incubating);
  const nextHatch = Math.min(...incubating.map((e) => e.hatchAt ?? Infinity));
  const nextReturn = Math.min(...inCoop.map((e) => e.life.away?.endsAt ?? Infinity));
  const t = useClock(Math.min(nextHatch, nextReturn));
  const waiting = c.eggs.length - incubating.length;
  const report = unseenReports(c)[0];
  const needsBackup = Object.keys(c.pets).length > 0 && now() - (c.settings.lastBackupAt ?? c.createdAt) > TUNING.backupNudgeMs;
  const open = (id: string): void => {
    sfx.play('tap');
    navigate(`#/pet/${id}`);
  };
  const openNote = (id: string): void => {
    sfx.play('tap');
    navigate(`#/note/${id}`);
  };
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>{c.coopName}</h2>
          <p class="sub">
            {inCoop.length}/{TUNING.coopSlots} pets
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
      {report && <ReportCard key={report.id} report={report} />}
      <div class="panel notch scene-panel">
        <Scene
          pets={home.slice(0, TUNING.coopSlots)}
          eggs={incubating}
          notes={notes}
          awayCount={awayCount}
          onPet={open}
          onNote={openNote}
        />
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
      {inCoop.length > 0 ? (
        <div class="pet-chips">
          {inCoop.map((e) => {
            const status = petStatus(e);
            if (status === 'ran-away') {
              return (
                <a key={e.pet.id} href={`#/note/${e.pet.id}`} class="pet-chip note-chip notch">
                  {e.pet.name}'s note
                </a>
              );
            }
            return (
              <button key={e.pet.id} type="button" class={`pet-chip notch${e.life.away ? ' away' : ''}`} onClick={() => open(e.pet.id)}>
                {e.life.away ? `${e.pet.name} · back in ${countdown(timeLeft(e.life.away, t))}` : e.pet.name}
              </button>
            );
          })}
        </div>
      ) : (
        <p class="hint">No pets in the coop right now. Bring some back from the Meadow.</p>
      )}
      <NavBar current="home" />
    </main>
  );
}
