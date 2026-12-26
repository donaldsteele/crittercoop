import { describe, expect, it, vi } from 'vitest';
import type { PetTones, SoftSpecies } from '../softPet';

// Each species file, imported first into a fresh module graph, before the registry or the draw path: a species
// imports only the kit, so nothing it uses at its top level can be caught half made in an import cycle, and the
// registry still holds every species afterwards.
const SPECIES_FILES = import.meta.glob<Record<string, unknown>>(['./*.ts', '!./*.test.ts', '!./index.ts']);

const TONES: PetTones = { dark: '#201018', main: '#d07030', light: '#f0e0c0', accent: '#c05070', eye: '#102040', shine: '#f8f8f0', pattern: '#40a0a0', extra: '#a0a040' };

describe('species files', () => {
  it('there is one per species in the registry', async () => {
    vi.resetModules();
    const { SOFT_SPECIES } = await import('./index');
    expect(Object.keys(SPECIES_FILES)).toHaveLength(Object.keys(SOFT_SPECIES).length);
  });

  it.each(Object.keys(SPECIES_FILES))('%s can be imported first, and then everything else works', async (path) => {
    vi.resetModules();
    const mod = await SPECIES_FILES[path]!();
    const species = Object.values(mod).find((v): v is SoftSpecies => typeof v === 'object' && v !== null && 'paint' in v);
    expect(species, path).toBeDefined();
    const { recordingCtx } = await import('../../../test/recordingCtx');
    const rec = recordingCtx();
    expect(() => species!.paint(rec.ctx, { stage: 'baby', frame: 'idle0', tones: TONES, pattern: 0 })).not.toThrow();
    // the registry and the draw path load after it, with every species in place
    const { SOFT_SPECIES } = await import('./index');
    for (const [key, s] of Object.entries(SOFT_SPECIES)) expect(s, key).toBeDefined();
    expect(Object.values(SOFT_SPECIES)).toContain(species);
    const draw = await import('../softPetDraw');
    expect(draw.drawSoftPet(recordingCtx().ctx, Object.keys(SOFT_SPECIES)[0]!, { stage: 'baby', frame: 'idle0', tones: TONES, pattern: 0 }, 1, 0, 0, 32)).toBe(true);
  });
});
