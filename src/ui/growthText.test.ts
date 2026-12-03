import { describe, expect, it } from 'vitest';
import { DRIFT_TRAITS, TUNING } from '../data';
import type { Pet } from '../core/types';
import { driftText, growsUpText, isDriftTrait, stageName } from './growthText';

const HOUR = 3_600_000;

describe('growsUpText', () => {
  it('rounds up to whole days from a day on, and to whole hours (at least 1) below it', () => {
    expect(growsUpText(72 * HOUR)).toBe('Grows up in about 3 days.');
    expect(growsUpText(24 * HOUR)).toBe('Grows up in about 1 day.');
    expect(growsUpText(24 * HOUR - 60_000)).toBe('Grows up in about 24 hours.');
    expect(growsUpText(30 * 60_000)).toBe('Grows up in about 1 hour.');
    expect(growsUpText(0)).toBe('Grows up in about 1 hour.');
    expect(growsUpText(5 * HOUR)).toBe('Grows up in about 5 hours.');
  });
});

describe('driftText', () => {
  it('names the pet with the aloof and clingy lines', () => {
    expect(driftText('Pip', DRIFT_TRAITS.aloof.id)).toBe('Pip seems a little aloof lately.');
    expect(driftText('Pip', DRIFT_TRAITS.clingy.id)).toBe('Pip has grown clingy.');
  });
});

describe('stageName', () => {
  it('is Baby before growing up and Adult after', () => {
    const baby = { stage: 'baby', coopAgeMs: TUNING.babyToAdultMs } as Pet;
    expect(stageName(baby)).toBe('Baby');
    expect(stageName({ ...baby, stage: 'adult' })).toBe('Adult');
  });
});

describe('isDriftTrait', () => {
  it('is true only for the drift traits', () => {
    expect(isDriftTrait(21)).toBe(true);
    expect(isDriftTrait(22)).toBe(true);
    expect(isDriftTrait(20)).toBe(false);
    expect(isDriftTrait(0)).toBe(false);
  });
});
