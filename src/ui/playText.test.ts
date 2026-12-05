import { describe, expect, it } from 'vitest';
import type { PlayOutcome } from '../core/playOps';
import { bestLines, bestText, finishErrorText, medalCountText, medalName, medalWonText, newBestText, outcomeLines, playRefusalText, statName } from './playText';

const outcome = (o: Partial<PlayOutcome & { score: number }> = {}): PlayOutcome & { score: number } => ({
  score: 64, stat: 'wits', points: 3, gained: 3, limit: 'none', fun: 25, favourite: false, gaveUp: false, repeat: false,
  trainingLeft: 3, best: { score: 64, isNew: false, medal: 'none', medalUp: false }, ...o,
});

describe('playRefusalText', () => {
  it('has a line for every refusal', () => {
    expect(playRefusalText('Pip', 'tired')).toBe('Pip is too tired. Cook a treat in the Kitchen?');
    expect(playRefusalText('Pip', 'asleep')).toBe('Pip is asleep');
    expect(playRefusalText('Pip', 'in-meadow')).toBe('Pip is resting in the Meadow');
    expect(playRefusalText('Pip', 'away')).toBe('Pip is away exploring');
    expect(playRefusalText('Pip', 'ran-away')).toBe('Pip ran away');
    expect(playRefusalText('Pip', 'no-pet')).toBe("That pet isn't here.");
  });
});

describe('finishErrorText', () => {
  it('says the pet has gone for away, ran-away and in-meadow', () => {
    for (const e of ['away', 'ran-away', 'in-meadow']) expect(finishErrorText('Pip', e)).toBe("Pip isn't here any more.");
  });

  it('uses the refusal text for the other refusals', () => {
    expect(finishErrorText('Pip', 'asleep')).toBe('Pip is asleep');
    expect(finishErrorText('Pip', 'no-pet')).toBe("That pet isn't here.");
  });

  it("uses the update banner's wording for an outdated tab", () => {
    expect(finishErrorText('Pip', 'outdated')).toBe('Critter Coop was updated in another tab. Reload to keep playing.');
  });

  it('has a gentle generic line for no-game, bad-result and anything else', () => {
    for (const e of ['no-game', 'bad-result', 'no-coop']) {
      expect(finishErrorText('Pip', e)).toBe('Something went wrong. Nothing was changed.');
    }
  });
});

describe('statName', () => {
  it('capitalises the stat', () => {
    expect(statName('speed')).toBe('Speed');
    expect(statName('wits')).toBe('Wits');
    expect(statName('brawn')).toBe('Brawn');
    expect(statName('charm')).toBe('Charm');
  });
});

describe('outcomeLines', () => {
  it('lists the score, the stat gained and the Fun', () => {
    expect(outcomeLines('Pip', 'match', outcome())).toEqual(['Score: 64', 'Wits +3', 'Fun +25']);
  });

  it('says when the day allowance stopped training', () => {
    const o = outcome({ gained: 0, limit: 'day', trainingLeft: 0 });
    expect(outcomeLines('Pip', 'match', o)).toEqual(['Score: 64', 'Pip has trained enough for today.', 'Fun +25']);
  });

  it('says when the stat is at the training cap', () => {
    const o = outcome({ stat: 'speed', gained: 0, limit: 'cap' });
    expect(outcomeLines('Pip', 'snack-catch', o)).toEqual(['Score: 64', "Pip's Speed can't go higher by playing.", 'Fun +25']);
  });

  it('says there was no training for a score of 0', () => {
    const o = outcome({ score: 0, points: 0, gained: 0, fun: 20 });
    expect(outcomeLines('Pip', 'match', o)).toEqual(['Score: 0', 'No training this time.', 'Fun +20']);
  });

  it('ends with the favourite line', () => {
    const o = outcome({ stat: 'brawn', favourite: true, fun: 40 });
    expect(outcomeLines('Pip', 'hop', o)).toEqual(['Score: 64', 'Brawn +3', 'Fun +40', 'Pip loves Hop!']);
  });

  it('rounds the Fun gained, which can be fractional', () => {
    expect(outcomeLines('Pip', 'match', outcome({ fun: 24.6 }))[2]).toBe('Fun +25');
  });

  it('drops the Fun line when the rounded Fun gained is 0', () => {
    expect(outcomeLines('Pip', 'match', outcome({ fun: 0.0033 }))).toEqual(['Score: 64', 'Wits +3']);
    expect(outcomeLines('Pip', 'match', outcome({ fun: 0, favourite: true }))).toEqual(['Score: 64', 'Wits +3', 'Pip loves Match!']);
  });

  it('puts the gave-up line first', () => {
    const o = outcome({ gaveUp: true, favourite: true });
    expect(outcomeLines('Pip', 'match', o)).toEqual([
      'Pip got bored and flopped down.', 'Score: 64', 'Wits +3', 'Fun +25', 'Pip loves Match!',
    ]);
  });
});

describe('best and medal text', () => {
  it('words bests and medals', () => {
    expect(bestText(23)).toBe('Best 23');
    expect(bestText(23.9)).toBe('Best 23');
    expect(medalName('silver')).toBe('Silver medal');
    expect(medalName('gold')).toBe('Gold medal');
    expect(medalCountText(5, 8)).toBe('Medals 5 of 8');
    expect(newBestText).toBe('New best!');
    expect(medalWonText('gold')).toBe('Gold medal!');
  });

  it('bestLines names a new best and a medal won, and is empty otherwise', () => {
    expect(bestLines({ score: 9, isNew: false, medal: 'gold', medalUp: false })).toEqual([]);
    expect(bestLines({ score: 9, isNew: true, medal: 'none', medalUp: false })).toEqual(['New best!']);
    expect(bestLines({ score: 9, isNew: true, medal: 'silver', medalUp: true })).toEqual(['New best!', 'Silver medal!']);
  });

  it('outcomeLines puts the best lines after the score', () => {
    const lines = outcomeLines('Pip', 'match', outcome({ best: { score: 64, isNew: true, medal: 'gold', medalUp: true } }));
    expect(lines.slice(0, 3)).toEqual(['Score: 64', 'New best!', 'Gold medal!']);
  });
});
