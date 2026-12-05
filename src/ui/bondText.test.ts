import { describe, expect, it } from 'vitest';
import { bondStepUpText, trickLine, unlockLabel } from './bondText';

describe('bondStepUpText', () => {
  it('keeps the first sentence and adds what the step unlocks', () => {
    expect(bondStepUpText('Pip', 'friendly')).toBe('Pip and you are now Friendly!');
    expect(bondStepUpText('Pip', 'close')).toBe('Pip and you are now Close! Pip learned a trick.');
    expect(bondStepUpText('Pip', 'trusted')).toBe('Pip and you are now Trusted! Pip trains 2 more points a day.');
    expect(bondStepUpText('Pip', 'best')).toBe('Pip and you are now Best Friends! Pip will bring you gifts.');
  });
});

describe('trick and unlock text', () => {
  it('says the trick', () => expect(trickLine('Pip', 'hop')).toBe('Pip does a hop!'));
  it('labels unlocks', () => {
    expect(unlockLabel('close', 30)).toBe('Unlocked:');
    expect(unlockLabel('close', 24)).toBe('At Close:');
    expect(unlockLabel('best', 79)).toBe('At Best:');
  });
});
