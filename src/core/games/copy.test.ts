import { describe, expect, it } from 'vitest';
import { COPY_RULES as R, GAME_TUNING } from '../../data';
import { gameTier } from './common';
import { copyScore, copySequence, gapMs, litMs, litPad, newCopy, pressPad, showMs, stepCopy } from './copy';
import type { CopyEvent, CopyState } from './copy';

const DURATION = GAME_TUNING.copy.durationMs;
const ID = 6;
const SEED = 777;

/** Step in 16 ms frames until time `to` (or the end), collecting events. */
function runTo(s: CopyState, to: number, events: CopyEvent[] = []): CopyState {
  let cur = s;
  while (!cur.done && cur.t < to) {
    cur = stepCopy(cur, Math.min(16, to - cur.t));
    events.push(...cur.events);
  }
  return cur;
}
const toPhase = (s: CopyState, phase: CopyState['phase']): CopyState => {
  let cur = s;
  while (!cur.done && cur.phase !== phase) cur = stepCopy(cur, 16);
  return cur;
};
/** Into the show, to the moment its first step lights. */
const toFirstStep = (s: CopyState): CopyState => {
  let cur = toPhase(s, 'show');
  const at = cur.phaseAt + R.leadMs;
  cur = runTo(cur, at);
  return stepCopy(cur, 10);
};
const wrongPad = (s: CopyState): number => (s.seq[s.pos]! + 1) % R.pads;

/** Plays right every time, `react` ms per press, after each show. */
function bot(seed: number, react: number, until = DURATION): CopyState {
  let s = newCopy(seed, null);
  while (!s.done && s.t < until) {
    s = toPhase(s, 'input');
    for (let i = 0; i < s.round && !s.done; i++) {
      s = runTo(s, s.t + react);
      s = pressPad(s, s.seq[s.pos]!).state;
    }
  }
  return s;
}

describe('copySequence', () => {
  it('is deterministic, long enough, and uses all four pads', () => {
    expect(copySequence(SEED)).toEqual(copySequence(SEED));
    expect(copySequence(SEED)).not.toEqual(copySequence(SEED + 1));
    expect(copySequence(SEED)).toHaveLength(R.seqLen);
    expect(new Set(copySequence(SEED))).toEqual(new Set([0, 1, 2, 3]));
  });
  it('round n shows the first n steps: later rounds keep earlier steps', () => {
    expect(newCopy(SEED, null).seq).toEqual(copySequence(SEED));
  });
});

describe('the show', () => {
  it('starts with a pause, then says watch, lights each step in turn, then your-turn', () => {
    const ev: CopyEvent[] = [];
    let s = newCopy(SEED, null);
    s = runTo(s, R.pauseMs - 20, ev);
    expect(ev).toEqual([]);
    expect(s.phase).toBe('pause');
    s = runTo(s, R.pauseMs + showMs(1) + 40, ev);
    expect(ev).toEqual([{ type: 'watch' }, { type: 'lit', pad: s.seq[0]! }, { type: 'your-turn' }]);
    expect(s.phase).toBe('input');
  });

  it('lights a pad for litMs then goes dark for the gap', () => {
    let s = toPhase(newCopy(SEED, null), 'input');
    s = pressPad(s, s.seq[0]!).state; // round 1 done, round 2 now
    s = toFirstStep(s);
    expect(litPad(s)).toBe(s.seq[0]);
    s = runTo(s, s.phaseAt + R.leadMs + litMs(2) + 10);
    expect(litPad(s)).toBeNull();
    s = runTo(s, s.phaseAt + R.leadMs + litMs(2) + gapMs(2) + 10);
    expect(litPad(s)).toBe(s.seq[1]);
  });

  it('speeds up with length, but never below the floors', () => {
    expect(litMs(1)).toBe(R.litStart);
    expect(litMs(5)).toBeLessThan(litMs(1));
    expect(litMs(30)).toBe(R.litMin);
    expect(gapMs(30)).toBe(R.gapMin);
  });

  it('ignores presses during a pause or a show', () => {
    const s = newCopy(SEED, null);
    expect(pressPad(s, s.seq[0]!)).toEqual({ state: s, event: 'ignored' });
    const shown = toPhase(s, 'show');
    expect(pressPad(shown, shown.seq[0]!)).toEqual({ state: shown, event: 'ignored' });
    expect(copyScore(shown)).toBe(0);
  });

  it('a huge dt is clamped: it cannot skip the show', () => {
    const s = stepCopy(newCopy(SEED, null), 1e7);
    expect(s.t).toBeLessThan(1000);
    expect(s.phase).not.toBe('input');
    expect(s.done).toBe(false);
  });
});

describe('pressPad', () => {
  it('a right press scores 1; finishing round n adds n', () => {
    let s = toPhase(newCopy(SEED, null), 'input');
    let r = pressPad(s, s.seq[0]!);
    expect(r.event).toBe('round');
    expect(copyScore(r.state)).toBe(1 + 1);
    expect(r.state.round).toBe(2);
    expect(r.state.phase).toBe('pause');
    s = toPhase(r.state, 'input');
    r = pressPad(s, s.seq[0]!);
    expect(r.event).toBe('right');
    expect(copyScore(r.state)).toBe(2 + 1);
    r = pressPad(r.state, r.state.seq[1]!);
    expect(r.event).toBe('round');
    expect(copyScore(r.state)).toBe(2 + 1 + 1 + 2);
  });

  it('a wrong press scores nothing and replays the same round from its first step', () => {
    let s = toPhase(newCopy(SEED, null), 'input');
    s = toPhase(pressPad(s, s.seq[0]!).state, 'input');
    s = pressPad(s, s.seq[0]!).state; // one right in round 2
    const before = copyScore(s);
    const r = pressPad(s, wrongPad(s));
    expect(r.event).toBe('wrong');
    expect(copyScore(r.state)).toBe(before);
    expect(r.state.mistakes).toBe(1);
    expect(r.state.round).toBe(2);
    expect(r.state.pos).toBe(0);
    expect(r.state.phase).toBe('pause');
    const again = toFirstStep(r.state);
    expect(litPad(again)).toBe(again.seq[0]);
  });

  it('the third mistake ends the game, not given up', () => {
    let s = newCopy(SEED, null);
    for (let i = 1; i <= R.maxMistakes; i++) {
      s = toPhase(s, 'input');
      const r = pressPad(s, wrongPad(s));
      expect(r.event).toBe(i === R.maxMistakes ? 'over' : 'wrong');
      s = r.state;
    }
    expect(s.done).toBe(true);
    expect(s.gaveUp).toBe(false);
    expect(s.mistakes).toBe(3);
  });

  it('ignores presses after done and does not move the clock', () => {
    const s = runTo(newCopy(SEED, null), DURATION + 1);
    expect(s.done).toBe(true);
    expect(pressPad(s, 0)).toEqual({ state: s, event: 'ignored' });
    expect(stepCopy(s, 500).t).toBe(s.t);
  });
});

describe('ending', () => {
  it('ends at the duration, even mid-round, without giving up', () => {
    const s = runTo(newCopy(SEED, null), DURATION + 1000);
    expect(s.done).toBe(true);
    expect(s.gaveUp).toBe(false);
    expect(s.t).toBeGreaterThanOrEqual(DURATION);
  });

  it('ends at an earlier giveUp with gaveUp, mid-show', () => {
    const s = runTo(newCopy(SEED, 1000), 5000);
    expect(s.done).toBe(true);
    expect(s.gaveUp).toBe(true);
    expect(s.phase).toBe('show');
    expect(s.t).toBeLessThan(1100);
  });
});

describe('reachable tiers', () => {
  const [t1, t2] = GAME_TUNING.copy.tiers;
  it('a steady 600 ms player over many seeds reaches both tiers', () => {
    for (const seed of Array.from({ length: 10 }, (_, i) => 5 + i * 7919)) {
      const s = bot(seed, 600);
      expect(s.mistakes).toBe(0);
      expect(copyScore(s)).toBeGreaterThanOrEqual(t2);
      expect(gameTier(ID, copyScore(s))).toBe(2);
    }
  });
  it('a slower 800 ms player still reaches tier 2', () => {
    for (const seed of [5, 7924, 15843]) expect(gameTier(ID, copyScore(bot(seed, 800)))).toBe(2);
  });
  it('finishing round 5 is tier 1 and round 7 tier 2; rounds 4 and 6 are not', () => {
    const at = (round: number): number => (() => {
      let s = newCopy(SEED, null);
      while (s.round <= round) {
        s = toPhase(s, 'input');
        for (let i = 0; i < s.round && s.round <= round; i++) s = pressPad(s, s.seq[s.pos]!).state;
      }
      return copyScore(s);
    })();
    expect(gameTier(ID, at(5))).toBe(1);
    expect(gameTier(ID, at(4))).toBe(0);
    expect(at(5)).toBeGreaterThanOrEqual(t1);
    expect(at(7)).toBe(56);
    expect(gameTier(ID, at(7))).toBe(2);
    expect(gameTier(ID, at(6))).toBe(1);
    expect(at(7)).toBeGreaterThanOrEqual(t2);
  });
  it('wrong play does not score', () => {
    let s = toPhase(newCopy(SEED, null), 'input');
    s = pressPad(s, wrongPad(s)).state;
    expect(copyScore(s)).toBe(0);
  });
});
