import { signal } from '@preact/signals';
import { bondStep, bondValue } from '../core/bond';
import { newCoop, tick } from '../core/coop';
import { achievementsSince, settleAchievements } from '../core/achievements';
import { goalsDoneSince } from '../core/goals';
import type { CoopEvent } from '../core/coop';
import { browserEnv } from '../core/env';
import type { Env } from '../core/env';
import type { BondStep, CoopState, OpResult } from '../core/types';
import { FOODS, getDish } from '../data';
import { bondStepUpText } from './bondText';
import { goalToastText } from './goalText';
import { festivalDoneSince } from '../core/festival';
import { festivalToastText } from './festivalText';
import { titleToastFor } from './titleText';
import { preloadSprites } from '../render/petRenderer';
import { preloadSparArt } from '../render/sparArt';
import type { SaveFile } from '../store/save';
import { loadSave, requestPersistence, writeSave } from '../store/save';
import { announceSaved, onOtherTabSaved } from '../store/tabs';

export const coop = signal<CoopState | null>(null);
/**
 * Anything but 'ok' means nothing is written this session. 'unavailable': storage is blocked. 'corrupt': the stored
 * save can't be read and must be kept as it is. 'newer': a newer version saved it. 'outdated': another tab updated the
 * app under this one, so this tab's old code stops changing the coop until it is reloaded.
 */
export const storage = signal<'ok' | 'unavailable' | 'corrupt' | 'newer' | 'outdated'>('ok');
/**
 * Coop events (hatches, growing up, drift, returns, runaways, treats) that no screen has shown yet. Each tick adds its
 * events; the Coop and pet pages toast them and clear the list, so an event is shown once, wherever the player is.
 */
export const lastEvents = signal<CoopEvent[]>([]);
/** The toast for a pet that just reached a new Bond step, set by runOp and shown by BondToast. */
export const bondToast = signal<{ text: string; id: number } | null>(null);
let bondToastId = 0;
/** What the last op that finished a goal paid, shown by GoalToast. */
export const goalToast = signal<{ text: string; id: number } | null>(null);
let goalToastId = 0;
/** What the last op that finished the week's festival said, shown by FestivalToast. */
export const festivalToast = signal<{ text: string; id: number } | null>(null);
let festivalToastId = 0;
/** What the last op that earned titles showed, by TitleToast. */
export const titleToast = signal<{ text: string; id: number } | null>(null);
let titleToastId = 0;
/** The "Welcome back" line after the pet sitter hands the pets back, shown by WelcomeToast on any screen. */
export const welcomeToast = signal<{ text: string; id: number } | null>(null);
let welcomeToastId = 0;
export function showWelcome(text: string): void {
  welcomeToast.value = { text, id: ++welcomeToastId };
}
/** Unseen events kept for the next Coop or pet page; older ones drop off so a long absence is one short toast. */
const MAX_UNSEEN_EVENTS = 6;
/** Decided when the save loads (before the first tick can hatch the egg), so a reload mid-egg still greets the pet. */
export const onboarding = signal(true);
/** True once the sprite sheets have finished loading (or failed to), so a canvas drawn earlier can draw again. */
export const artReady = signal(false);

const TICK_MS = 15_000;
/** A tick with no events is only saved if nothing was saved for this long, so idle tabs don't write and broadcast every tick. */
const TICK_SAVE_MS = 60_000;
/** Writes tried per save when other tabs keep saving first (each stale write reloads and re-applies the op). */
const WRITE_ATTEMPTS = 3;

let env: Env = browserEnv;
/** Revision of the save this tab last loaded or wrote; the base for the next write. */
let revision = 0;
/** Game-clock time of this tab's last successful save. */
let lastSavedAt = -Infinity;
/** Ops, saves and reloads run one at a time so each write starts from the latest revision. */
let queue: Promise<unknown> = Promise.resolve();
let stopLoops: (() => void) | undefined;

/** A function, not an inline comparison, so TypeScript doesn't narrow `storage` across an await. */
function isOutdated(): boolean {
  return storage.value === 'outdated';
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
}

/** The game clock and randomness, for building spar payloads that change nothing in the coop. */
export function gameEnv(): Env {
  return env;
}

/** The current time from the game clock. */
export function now(): number {
  return env.now();
}

/**
 * Save `next`. On a stale write, reload the other tab's save, re-apply `redo` to it and try again, up to
 * WRITE_ATTEMPTS writes in all. If every attempt is stale, the change stays in memory for the next save.
 */
async function persist<T>(next: CoopState, result: OpResult<T>, redo: (c: CoopState) => OpResult<T>): Promise<OpResult<T>> {
  let current = result;
  let toWrite = next;
  for (let attempt = 1; ; attempt++) {
    if (storage.value !== 'ok') return current;
    const w = await writeSave(toWrite, revision, env.now());
    if (w.ok) {
      saved(w.revision);
      return current;
    }
    if (w.reason !== 'stale') {
      storage.value = w.reason;
      return current;
    }
    if (attempt >= WRITE_ATTEMPTS) return current;
    const loaded = await loadSave();
    if (isOutdated()) return current; // frozen while the save was loading: change nothing
    if (loaded.status !== 'ok' && loaded.status !== 'empty') {
      storage.value = loaded.status;
      return current;
    }
    const base = loaded.status === 'ok' ? loaded.save.coop : null;
    revision = loaded.status === 'ok' ? loaded.save.revision : 0;
    const retry = base ? redo(base) : current;
    if (!retry.ok) {
      coop.value = base;
      return retry;
    }
    coop.value = retry.coop;
    current = retry;
    toWrite = retry.coop;
  }
}

function saved(rev: number): void {
  revision = rev;
  lastSavedAt = env.now();
  announceSaved(rev);
}

/** When an op reports a Bond step-up, toast the pet that crossed it (the one whose step rose). */
function announceBond<T>(before: CoopState, result: OpResult<T>): OpResult<T> {
  const step = result.ok ? (result as { bondStepUp?: BondStep }).bondStepUp : undefined;
  if (!result.ok || !step) return result;
  const pet = Object.values(result.coop.pets).find((e) => {
    const was = before.pets[e.pet.id];
    return bondStep(bondValue(e)) === step && (!was || bondStep(bondValue(was)) !== step);
  });
  if (pet) bondToast.value = { text: bondStepUpText(pet.pet.name, step), id: ++bondToastId };
  return result;
}

/** When an op finishes goals, toast them (one message for the batch) with what they paid. */
function announceGoals<T>(before: CoopState, result: OpResult<T>): OpResult<T> {
  if (!result.ok) return result;
  const done = goalsDoneSince(before, result.coop);
  if (done.length === 0) return result;
  const text = done
    .map((d) => {
      const food = FOODS.find((f) => f.id === d.reward.foodId)?.name ?? 'a snack';
      const dish = d.bonusDishId === undefined ? undefined : (getDish(d.bonusDishId)?.name ?? 'a treat');
      return goalToastText(d.goal.text, food, d.reward.count, dish);
    })
    .join(' ');
  goalToast.value = { text, id: ++goalToastId };
  return result;
}

/** When an op earns titles, toast them: one summary for a coop's first settle, else each new title with its hat. */
function announceTitles<T>(before: CoopState, result: OpResult<T>): OpResult<T> {
  if (!result.ok) return result;
  const { summary, earned } = achievementsSince(before, result.coop);
  if (earned.length === 0) return result;
  titleToast.value = { text: titleToastFor(summary, earned), id: ++titleToastId };
  return result;
}

/** When an op finishes the week's festival, toast what it paid. */
function announceFestival<T>(before: CoopState, result: OpResult<T>): OpResult<T> {
  if (!result.ok) return result;
  const done = festivalDoneSince(before, result.coop);
  if (done) festivalToast.value = { text: festivalToastText(done), id: ++festivalToastId };
  return result;
}

const announce = <T>(before: CoopState, result: OpResult<T>): OpResult<T> =>
  announceFestival(before, announceTitles(before, announceGoals(before, announceBond(before, result))));

/** An op's result with the titles it earned settled in, so they save in the same write. */
function settled<T>(r: OpResult<T>, at: number): OpResult<T> {
  return r.ok ? { ...r, coop: settleAchievements(r.coop, at) } : r;
}

export function runOp<T>(op: (c: CoopState, env: Env) => OpResult<T>): Promise<OpResult<T>> {
  return applyOp(op, () => true);
}

function applyOp<T>(op: (c: CoopState, env: Env) => OpResult<T>, shouldSave: (before: CoopState, after: CoopState) => boolean): Promise<OpResult<T>> {
  return enqueue(async () => {
    if (isOutdated()) return { ok: false, error: 'outdated' };
    const current = coop.value;
    if (!current) return { ok: false, error: 'no-coop' };
    // The coop the op last ran on: a stale retry re-runs it on the reloaded save, and only that save's changes are announced.
    let base = current;
    const run = (c: CoopState, e: Env): OpResult<T> => {
      base = c;
      return settled(op(c, e), e.now());
    };
    const result = run(current, env);
    if (!result.ok) return result;
    coop.value = result.coop;
    if (!shouldSave(current, result.coop)) return announce(current, result);
    const saved = await persist(result.coop, result, (c) => run(c, env));
    return announce(base, saved);
  });
}

/** Make the first coop. If another tab saved a coop meanwhile, that one is kept instead. */
export function createCoop(name: string): Promise<OpResult> {
  return enqueue(async () => {
    if (isOutdated()) return { ok: false, error: 'outdated' };
    // A new coop starts settled (no summary toast, no extra first save): it has nothing earned yet.
    const made = newCoop(name, env);
    const result = settled(made, env.now());
    if (!result.ok) return result;
    coop.value = result.coop;
    return persist(result.coop, result, (c) => ({ ok: true, coop: c }));
  });
}

/** What a backup exports: the current coop at the revision this tab last saw. */
export function currentSave(): SaveFile | null {
  const c = coop.value;
  return c ? { schema: 1, revision, savedAt: env.now(), coop: c } : null;
}

/** Replace the whole coop (restoring a backup). Saved like any op, so it lands on the latest revision; never over a newer save, nor from an outdated tab. `saved` is false when the write did not land (storage unavailable). */
export function replaceCoop(next: CoopState): Promise<OpResult<{ saved: boolean }>> {
  return enqueue(async () => {
    if (storage.value === 'newer' || storage.value === 'outdated') return { ok: false, error: storage.value };
    const before = revision;
    coop.value = next;
    await persist(next, { ok: true, coop: next }, () => ({ ok: true, coop: next }));
    return { ok: true, coop: coop.value ?? next, saved: revision !== before };
  });
}

/** Advance time: needs, hatching, the daily treat. Its events join the unseen ones in lastEvents. */
export async function runTick(): Promise<OpResult> {
  if (storage.value === 'newer' || storage.value === 'outdated') return { ok: false, error: storage.value };
  // The events of the op's last run: a stale write re-runs it on the reloaded coop, which replaces them.
  let fresh: CoopEvent[] = [];
  try {
    return await applyOp(
      (c, e) => {
        const r = tick(c, e);
        fresh = r.events;
        return { ok: true, coop: r.coop };
      },
      (before, after) => fresh.length > 0 || after.achievements !== before.achievements || env.now() - lastSavedAt >= TICK_SAVE_MS,
    );
  } finally {
    if (fresh.length > 0) lastEvents.value = [...lastEvents.value, ...fresh].slice(-MAX_UNSEEN_EVENTS);
  }
}

function reload(rev: number): Promise<void> {
  return enqueue(async () => {
    if (storage.value !== 'ok' || rev <= revision) return;
    const loaded = await loadSave();
    if (loaded.status === 'ok') {
      coop.value = loaded.save.coop;
      revision = loaded.save.revision;
    } else if (loaded.status !== 'empty') {
      storage.value = loaded.status;
    }
  });
}

function startLoops(): () => void {
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') void runTick();
  };
  const timer = setInterval(onVisible, TICK_MS);
  document.addEventListener('visibilitychange', onVisible);
  const unsubscribe = onOtherTabSaved((rev) => void reload(rev));
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    unsubscribe();
  };
}

export async function boot(bootEnv: Env = browserEnv): Promise<void> {
  resetState();
  env = bootEnv;
  const loaded = await loadSave();
  if (loaded.status === 'ok') {
    coop.value = loaded.save.coop;
    revision = loaded.save.revision;
  } else if (loaded.status !== 'empty') {
    storage.value = loaded.status;
  }
  onboarding.value = coop.value === null || Object.keys(coop.value.pets).length === 0;
  if (storage.value === 'newer') return;
  void requestPersistence();
  preloadSprites().catch(() => {}).finally(() => { artReady.value = true; }); // a missing sprite only leaves a blank canvas
  preloadSparArt().catch(() => {}); // likewise for spar icons and arena props
  stopLoops = startLoops();
  void runTick();
}

/**
 * Another tab updated the app under this one (`updatedElsewhere`): stop ticking and listening for other tabs' saves,
 * and refuse every op and write until a reload, so this tab's old code can't change the coop. Idempotent. A write
 * already under way still lands: it is schema 1, which the new version reads.
 */
export function freezeForUpdate(): void {
  stopLoops?.();
  stopLoops = undefined;
  // A newer save already blocks everything, and its screen offers the reload. A corrupt save is never written (persist
  // writes only when 'ok') and keeps its rescue banner, so only a tab that could still write becomes 'outdated'.
  if (storage.value === 'ok' || storage.value === 'unavailable') storage.value = 'outdated';
}

/** Stop the loops and forget all state. Used by boot and by tests. */
export function resetState(): void {
  stopLoops?.();
  stopLoops = undefined;
  coop.value = null;
  artReady.value = false;
  storage.value = 'ok';
  lastEvents.value = [];
  bondToast.value = null;
  goalToast.value = null;
  titleToast.value = null;
  festivalToast.value = null;
  welcomeToast.value = null;
  onboarding.value = true;
  revision = 0;
  lastSavedAt = -Infinity;
  queue = Promise.resolve();
  env = browserEnv;
}
