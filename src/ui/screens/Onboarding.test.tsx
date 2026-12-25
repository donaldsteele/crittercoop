import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { makeShare, newCoop, tick } from '../../core/coop';
import { localDay } from '../../core/day';
import { navigate } from '../router';
import { PENDING_ADOPT_KEY } from '../sharing';
import { boot, coop, onboarding, resetState, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});

afterEach(() => {
  cleanup();
  resetState();
});

async function startCoop(name: string): Promise<void> {
  const input = screen.getByLabelText<HTMLInputElement>('Name your coop');
  fireEvent.input(input, { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  await screen.findByText(/Hatches in/);
}

describe('Onboarding', () => {
  it('onboarding cleans the coop name', async () => {
    await boot(testEnv(T0, 1));
    render(<App />);
    expect(screen.getByText('Critter Coop')).toBeTruthy();
    const start = screen.getByRole<HTMLButtonElement>('button', { name: 'Start' });
    expect(start.disabled).toBe(true);
    const input = screen.getByLabelText<HTMLInputElement>('Name your coop');
    fireEvent.input(input, { target: { value: 'Moon barn!' } });
    expect(input.value).toBe('Moon barn');
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    expect(await screen.findByText('Hatches in 10:00')).toBeTruthy();
    expect(coop.value?.coopName).toBe('Moon barn');
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.coopName).toBe('Moon barn');
  });

  it('Start stays disabled for a name with nothing usable', async () => {
    await boot(testEnv(T0, 1));
    render(<App />);
    fireEvent.input(screen.getByLabelText('Name your coop'), { target: { value: '!!! ' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start' }).disabled).toBe(true);
  });

  it('onboarding works with storage unavailable and shows the banner', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked');
    });
    resetSaveStore();
    await boot(testEnv(T0, 1));
    render(<App />);
    const banner = "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets.";
    expect(screen.getByText(banner)).toBeTruthy();
    await startCoop('Moon barn');
    expect(coop.value?.coopName).toBe('Moon barn');
    expect(screen.getByText(banner)).toBeTruthy();
  });

  it('the egg hatches, the pet can be renamed and the app opens its page', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    render(<App />);
    await startCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const [id] = Object.keys(coop.value!.pets);
    const pet = coop.value!.pets[id!]!.pet;
    expect(await screen.findByText(`Say hi to ${pet.name}!`)).toBeTruthy();
    const input = screen.getByLabelText<HTMLInputElement>('Name');
    fireEvent.input(input, { target: { value: 'Pip!' } });
    expect(input.value).toBe('Pip');
    expect(screen.getByText('Say hi to Pip!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(coop.value!.pets[id!]!.pet.name).toBe('Pip');
  });

  it('a newer save shows the blocking screen', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 2, revision: 1, savedAt: 1, coop: {} }, saveStore());
    await boot(testEnv(T0, 1));
    render(<App />);
    expect(screen.getByText('This save is from a newer Critter Coop. Reload to update.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.queryByText('Name your coop')).toBeNull();
  });
});

/** Boots a fresh device, makes a coop and hatches its egg, up to the greeting. */
async function toGreeting() {
  const env = testEnv(T0, 1);
  await boot(env);
  render(<App />);
  await startCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await act(async () => {
    await runTick();
  });
  const [id] = Object.keys(coop.value!.pets);
  await screen.findByRole('button', { name: 'Continue' });
  return { env, id: id! };
}

describe('Onboarding keeper', () => {
  it('after the greeting, a new player makes a keeper: Done stores it and opens #/pet/<id>', async () => {
    const { id } = await toGreeting();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { name: 'Make your keeper' })).toBeTruthy();
    expect(screen.getByText('This is you in the yard. You can change it any time in Settings.')).toBeTruthy();
    expect(location.hash).not.toBe(`#/pet/${id}`);
    expect(onboarding.value).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Deep' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Curly' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Silver' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Leaf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(coop.value!.keeper).toEqual({ skin: 3, hair: 2, hairColor: 4, shirt: 3 });
    expect(onboarding.value).toBe(false);
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.keeper).toEqual({ skin: 3, hair: 2, hairColor: 4, shirt: 3 });
  });

  it('Later in onboarding keeps no keeper, stores keeperAsked today, and opens #/pet/<id>', async () => {
    const { env, id } = await toGreeting();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(coop.value!.keeper).toBeUndefined();
    expect(coop.value!.keeperAsked).toBe(localDay(env.now()));
    expect(onboarding.value).toBe(false);
  });

  it('with a pending adopt code the greeting goes straight to #/adopt/<code>, no creator', async () => {
    const friendEnv = testEnv(T0 - 3_600_000, 99);
    const made = newCoop('Sunny barn', friendEnv);
    if (!made.ok) throw new Error('newCoop failed');
    friendEnv.advance(TUNING.hatchMs);
    const hatched = tick(made.coop, friendEnv).coop;
    const { code } = makeShare(hatched, Object.keys(hatched.pets)[0]!, 'copy', friendEnv);
    const env = testEnv(T0, 1);
    await boot(env);
    navigate(`#/adopt/${code}`);
    render(<App />);
    await waitFor(() => expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBe(code));
    await startCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adopt' })).toBeTruthy());
    expect(location.hash).toBe(`#/adopt/${code}`);
    expect(screen.queryByRole('heading', { name: 'Make your keeper' })).toBeNull();
    expect(coop.value!.keeper).toBeUndefined();
  });
});

describe('Onboarding after a reload', () => {
  it('greets a pet that hatched while the app was closed', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    const { createCoop } = await import('../state');
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await boot(env); // reopen: the first tick hatches the egg straight away
    render(<App />);
    await waitFor(() => expect(Object.keys(coop.value!.pets)).toHaveLength(1));
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(await screen.findByText(`Say hi to ${pet.name}!`)).toBeTruthy();
  });
});
