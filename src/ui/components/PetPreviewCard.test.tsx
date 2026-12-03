import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { Pet, Stage } from '../../core/types';
import { DRIFT_TRAITS, SPECIES, TRAITS } from '../../data';
import { PetPreviewCard } from './PetPreviewCard';

afterEach(() => cleanup());

const fox = SPECIES.find((s) => s.key === 'fox')!;
const brave = TRAITS.find((t) => t.key === 'brave')!;

function pet(stage: Stage, traits: [number, number] = [brave.id, DRIFT_TRAITS.aloof.id]): Pet {
  return {
    id: 'aaaaaaaaaaaa', name: 'Pip', seed: 1, stage,
    genes: { speciesId: fox.id, formId: 1, patternId: 0, size: 'normal', traits, favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
    stats: { brawn: 30, speed: 30, wits: 30, charm: 30 },
    bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
    origin: { coopId: 'abcdef01', coopName: 'Moon barn', how: 'hatched' },
  };
}

describe('PetPreviewCard', () => {
  it('an adult says so under its name; a baby shows only its species', () => {
    render(<PetPreviewCard pet={pet('adult')} kind="copy" fromCoop="Moon barn" />);
    expect(screen.getByText(`${fox.name} · Adult`, { selector: '.sub' })).toBeTruthy();
    cleanup();
    render(<PetPreviewCard pet={pet('baby')} kind="copy" fromCoop="Moon barn" />);
    expect(screen.getByText(fox.name, { selector: '.sub' })).toBeTruthy();
    expect(screen.queryByText(/· Adult/)).toBeNull();
  });

  it('a drifted trait is a drift chip that says "shaped by care"; a born trait is a plain chip', () => {
    render(<PetPreviewCard pet={pet('adult')} kind="spar" fromCoop="Moon barn" />);
    const drift = screen.getByText('Aloof', { selector: '.chip' });
    expect(drift.className).toBe('chip drift');
    expect(drift.textContent).toBe('Aloof, shaped by care');
    expect(drift.querySelector('.visually-hidden')!.textContent).toBe(', shaped by care');
    const born = screen.getByText(brave.name, { selector: '.chip' });
    expect(born.className).toBe('chip');
    expect(born.querySelector('.visually-hidden')).toBeNull();
  });
});
