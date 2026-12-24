import { GAMES, GAME_INFO, TUNING, gameKeyOf } from '../data';
import type { GoalEvent } from '../data';
import type { StatKey } from '../data/stories';
import { playGame } from './care';
import { DK } from '../data/diaryKinds';
import { withEntry } from './coop';
import { withDiary } from './diary';
import type { Env } from './env';
import { gameTier, playEffects } from './games/common';
import { noteEvents } from './tally';
import type { GameResult } from './games/common';
import { noteBest, petBest, petMedal } from './medals';
import type { BestReport } from './medals';
import { readiness } from './needs';
import { todayRecord, trainLimit, trainStat, trainingLeft } from './training';
import { perkOf } from './trinketPerks';
import type { ActivityRefusal, CoopState, OpResult, PetEntry, PetId } from './types';

/** 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired', shared with the expedition and spar checks. */
export type PlayRefusal = ActivityRefusal;

export interface PlayOutcome {
  stat: StatKey; points: number; gained: number; limit: 'none' | 'day' | 'cap';
  /** Actual Fun gained after the clamp, measured from the pet's needs advanced to the finish time. */
  fun: number;
  favourite: boolean; gaveUp: boolean; repeat: boolean; trainingLeft: number;
  /** This pet's best score in the game after this run, and what the run did to it. */
  best: BestReport;
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const SESSION_ID = /^[0-9a-f]{12}$/;

export function canPlay(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: PlayRefusal } {
  return readiness(coop.pets[petId], now, TUNING.playMinEnergy);
}

/**
 * Apply a finished game once. Energy was checked at the start, so only presence and sleep are checked here: a pet
 * sent away, moved to the Meadow or put to sleep mid-game gets nothing. A finish of the session already applied
 * last (a double click, or the runOp retry onto a reloaded coop) returns `repeat` and changes nothing.
 * Errors: 'no-pet' | 'in-meadow' | 'ran-away' | 'away' | 'asleep' | 'no-game' | 'bad-result'.
 */
export function finishGame(coop: CoopState, petId: PetId, result: GameResult, env: Env): OpResult<{ outcome: PlayOutcome }> {
  const key = gameKeyOf(result.gameId);
  if (!key) return fail('no-game');
  const { score, sessionId } = result;
  if (!Number.isInteger(score) || score < 0) return fail('bad-result');
  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return fail('bad-result');

  const entry = coop.pets[petId];
  if (!entry) return fail('no-pet');
  const now = env.now();
  const stat = GAME_INFO[key].stat;
  // Favourites come from the frozen GAMES only; a hand-made favGame of a newer game earns no bonus.
  const fav = entry.pet.genes.favGame === result.gameId && GAMES.some((g) => g.id === result.gameId);
  const gaveUp = result.gaveUp === true;

  if (entry.life.train?.last === sessionId) {
    const outcome: PlayOutcome = {
      stat, points: 0, gained: 0, limit: 'none', fun: 0, favourite: fav, gaveUp, repeat: true,
      trainingLeft: trainingLeft(entry, now),
      best: { score: petBest(entry.life, result.gameId), isNew: false, medal: petMedal(entry.life, result.gameId), medalUp: false },
    };
    return { ok: true, coop, outcome };
  }

  const ready = readiness(entry, now, 0);
  if (!ready.ok) return fail(ready.reason);

  const tier = gameTier(result.gameId, score);
  const fx = playEffects(entry.pet);
  const perk = perkOf(entry.life);
  const funDelta = Math.max(0, TUNING.gameFun + tier * TUNING.gameTierFun + (fav ? TUNING.favGameFunBonus : 0) + fx.funBonus + (perk.gameFun ?? 0));
  const energyDelta = -Math.round(TUNING.gameEnergy * fx.energyMul * (perk.gameEnergyMul ?? 1));
  const hungerDelta = -TUNING.gameHunger;

  const r = playGame(entry, now, { fun: funDelta, energy: energyDelta, hunger: hungerDelta });

  const points = score === 0 ? 0 : 1 + tier;
  const allowed = Math.min(points, trainingLeft(entry, now));
  const trained = trainStat(r.entry.pet, stat, allowed);
  const gained = trained.gained;
  const limit: PlayOutcome['limit'] = allowed < points ? 'day' : gained < allowed ? 'cap' : 'none';

  const rec = todayRecord(r.entry.life, now);
  const train = { ...rec, points: rec.points + gained, last: sessionId };
  const noted = noteBest(petBest(r.entry.life, result.gameId), score, (s) => gameTier(result.gameId, s));
  const best = noted.best > 0 ? { ...r.entry.life.best, [result.gameId]: noted.best } : r.entry.life.best;
  const settled: PetEntry = { pet: trained.pet, life: { ...r.entry.life, train, ...(best ? { best } : {}) } };
  const { medal, medalUp } = noted.report;
  const next = medalUp && medal !== 'none'
    ? withDiary(settled, { at: now, k: DK.medal, a: result.gameId, b: medal === 'gold' ? 2 : 1 }) : settled;
  const outcome: PlayOutcome = {
    stat, points, gained, limit, fun: next.life.needs.fun - r.funBefore, favourite: fav, gaveUp, repeat: false,
    trainingLeft: Math.max(0, trainLimit(r.entry) - train.points), best: noted.report,
  };
  const events: GoalEvent[] = tier >= 1 ? ['game', 'game-medal'] : ['game'];
  return { ok: true, coop: noteEvents(withEntry(coop, next), events, now), outcome };
}
