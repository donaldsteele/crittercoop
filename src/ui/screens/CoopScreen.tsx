import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { yardPlacements } from '../../core/decor';
import { festivalNow } from '../../core/festival';
import { seasonLook } from '../../core/season';
import { titleOf } from '../../core/achievements';
import { petStatus, unseenReports } from '../../core/expeditionOps';
import { timeLeft } from '../../core/expedition';
import { openEncounter } from '../../core/expeditionPlan';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { EventToast } from '../components/EventToast';
import { Banner } from '../components/Banner';
import { NavBar } from '../components/NavBar';
import { ReportCard } from '../components/ReportCard';
import { Scene } from '../components/Scene';
import { PixelButton } from '../components/PixelButton';
import { SoundToggle } from '../components/SoundToggle';
import { DECORATE } from '../decorText';
import { useEventToast } from '../eventToast';
import { navigate } from '../router';
import { FestivalCard } from '../components/FestivalCard';
import { GoalsCard } from '../components/GoalsCard';
import { InstallCard } from '../components/InstallCard';
import { now, runTick } from '../state';
import { countdown } from './Onboarding';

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
  const toast = useEventToast(c);
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const home = inCoop.filter((e) => petStatus(e) === 'home');
  const notes = inCoop.filter((e) => petStatus(e) === 'ran-away');
  const awayCount = inCoop.filter((e) => e.life.away !== undefined).length;
  const incubating = c.eggs.filter((e) => e.incubating);
  const nextHatch = Math.min(...incubating.map((e) => e.hatchAt ?? Infinity));
  const nextReturn = Math.min(...inCoop.map((e) => e.life.away?.endsAt ?? Infinity));
  const t = useClock(Math.min(nextHatch, nextReturn));
  // Pets with a choice waiting, in coop order.
  const needy = inCoop.filter((e) => e.life.away && openEncounter(e.life.away, t) !== undefined);
  const nowMs = now();
  const fest = festivalNow(c, nowMs);
  const waiting = c.eggs.length - incubating.length;
  const report = unseenReports(c)[0];
  const needsBackup = Object.keys(c.pets).length > 0 && now() - (c.settings.lastBackupAt ?? c.createdAt) > TUNING.backupNudgeMs;
  const open = (id: string): void => {
    sfx.play('tap');
    navigate(`#/pet/${id}`);
  };
  const decorate = (): void => {
    sfx.play('tap');
    navigate('#/decorate');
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
          {titleOf(c) && <p class="coop-title">{titleOf(c)!.title}</p>}
          <p class="sub">
            {inCoop.length}/{TUNING.coopSlots} pets
          </p>
        </div>
        <div class="head-btns">
          <a href="#/journal" class="pixel-btn notch plain head-btn" onClick={() => sfx.play('tap')}>
            Journal
          </a>
          <a href="#/kitchen" class="pixel-btn notch plain head-btn" onClick={() => sfx.play('tap')}>
            Kitchen
          </a>
          <a href="#/gamenight" class="pixel-btn notch plain head-btn" onClick={() => sfx.play('tap')}>
            Game night
          </a>
          <a href="#/gift" class="pixel-btn notch plain head-btn" onClick={() => sfx.play('tap')}>
            Send a gift
          </a>
          <SoundToggle muted={c.settings.muted} />
        </div>
      </header>
      <InstallCard where="coop" now={now()} />
      {needsBackup && (
        <Banner>
          Time to back up your coop! <a href="#/settings">Open Settings</a>
        </Banner>
      )}
      {/* Always rendered, so a waiting choice is announced once, when it opens; the banner itself is not a live region. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {needy[0] ? `${needy[0].pet.name} needs you` : ''}
      </p>
      {needy[0] && (
        <Banner quiet>
          <a href={`#/quest/${needy[0].pet.id}`}>{needy[0].pet.name} needs you!</a>
          {needy.length > 1 && ` +${needy.length - 1} more`}
        </Banner>
      )}
      {toast && (
        <EventToast role="status">{toast}</EventToast>
      )}
      {report && <ReportCard key={report.id} report={report} />}
      <div class="panel notch scene-panel">
        <Scene
          pets={home.slice(0, TUNING.coopSlots)}
          eggs={incubating}
          notes={notes}
          awayCount={awayCount}
          festival={fest.def.key}
          season={seasonLook(c.settings, t)}
          decor={yardPlacements(c)}
          onPet={open}
          onNote={openNote}
        />
      </div>
      {/* In the body, not the header: the header already wraps at 360 px. */}
      <PixelButton variant="plain" class="decorate-btn" onClick={decorate}>
        {DECORATE}
      </PixelButton>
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
      <FestivalCard c={c} now={nowMs} />
      <GoalsCard c={c} now={now()} />
      <NavBar current="home" />
    </main>
  );
}
