import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { decodeGiftOrTeam } from '../../core/sharecode';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';
import { T0 } from './giftTestKit';

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

describe('ShareScreen team choice', () => {
  it('Send a team trip code shows a link that decodes as team with this pet', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const id = Object.keys(coop.value!.pets)[0]!;
    const name = coop.value!.pets[id]!.pet.name;
    navigate(`#/share/${id}`);
    render(<App />);
    expect(screen.getByText(`Your friend's pet takes ${name} along on a trip`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Send a team trip code/ }));
    const link = (await screen.findByTestId('share-link')).textContent!;
    expect(link).toContain('/team/');
    const d = decodeGiftOrTeam(link.split('/team/')[1]!);
    expect(d.ok && d.kind === 'team' && d.payload.pet.id).toBe(id);
  });
});

describe('ShareScreen hats', () => {
  it('says "Hats stay at home." only while the pet wears a hat', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const id = Object.keys(coop.value!.pets)[0]!;
    navigate(`#/share/${id}`);
    render(<App />);
    expect(screen.queryByText('Hats stay at home.')).toBeNull();
    const c = coop.value!;
    const e = c.pets[id]!;
    coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, hat: 1 } } } };
    expect(await screen.findByText('Hats stay at home.')).toBeTruthy();
  });

  it('does not say it for a pet that ran away', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const id = Object.keys(coop.value!.pets)[0]!;
    const c = coop.value!;
    const e = c.pets[id]!;
    coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, hat: 1, ranAwayAt: T0 } } } };
    navigate(`#/share/${id}`);
    render(<App />);
    expect(await screen.findByText(`${e.pet.name} ran away.`)).toBeTruthy();
    expect(screen.queryByText('Hats stay at home.')).toBeNull();
  });
});
