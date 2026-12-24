import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { navigate } from '../router';
import { startExpedition } from '../../core/expeditionOps';
import { boot, coop, createCoop, gameEnv, onboarding, resetState, runOp, runTick } from '../state';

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

async function hatched() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const entry = Object.values(coop.value!.pets)[0]!;
  return { env, id: entry.pet.id, name: entry.pet.name };
}

describe('NoteScreen', () => {
  it('a runaway leaves a note, the search finds the pet and care works again', async () => {
    const { env, id, name } = await hatched();
    env.advance(TUNING.runawayAfterMs + 60_000);
    await runTick();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pets' }));
    fireEvent.click(await screen.findByRole('link', { name: `${name}'s note` }));

    const note = await screen.findByLabelText(`${name}'s note`);
    expect(note.textContent!.toLowerCase()).toContain(name.toLowerCase()); // the pet's voice may change the case

    fireEvent.click(screen.getByRole('button', { name: /^Go looking in / }));
    expect(await screen.findByText(`${name} · back in`, { exact: false })).toBeTruthy();
    expect(location.hash).toBe('#/');

    env.advance(TUNING.searchMs);
    await act(async () => {
      await runTick();
    });
    navigate(`#/pet/${id}`);
    expect(await screen.findByRole('heading', { name: `You found ${name}!` })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Nice!' }));
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Feed' }).disabled).toBe(false));
    const saved = await loadSave();
    expect(saved.status).toBe('ok');
    if (saved.status !== 'ok') return;
    const life = saved.save.coop.pets[id]!.life;
    expect(life.needs).toEqual({ hunger: 60, fun: 60, energy: 60 });
    expect('ranAwayAt' in life).toBe(false);
  });

  it('a searching pet shows the search copy and countdown', async () => {
    const { env, id, name } = await hatched();
    env.advance(TUNING.runawayAfterMs + 60_000);
    await runTick();
    navigate(`#/note/${id}`);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Go looking in / }));
    navigate(`#/note/${id}`);
    expect(await screen.findByText(/^You're searching .* for /)).toBeTruthy();
    expect(screen.getByTestId('away-countdown').textContent).toMatch(/^Back in /);
  });

  it('a pet on an ordinary trip shows the trip, not "is home"', async () => {
    const { id, name } = await hatched();
    await runOp((c) => startExpedition(c, id, 1, gameEnv()));
    navigate(`#/note/${id}`);
    render(<App />);
    expect(await screen.findByText(`${name} is exploring Mossy Woods.`)).toBeTruthy();
    expect(screen.queryByText(`${name} is home.`)).toBeNull();
  });

  it("a pet that didn't run away is home", async () => {
    const { id, name } = await hatched();
    navigate(`#/note/${id}`);
    render(<App />);
    expect(await screen.findByText(`${name} is home.`)).toBeTruthy();
    expect(screen.getByRole('link', { name: `See ${name}` }).getAttribute('href')).toBe(`#/pet/${id}`);
  });

  it('an unknown pet gets a link back to the Coop', async () => {
    await hatched();
    navigate('#/note/nope');
    render(<App />);
    expect(await screen.findByText("That pet isn't here.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the coop' }).getAttribute('href')).toBe('#/');
  });
});

describe('NoteScreen with unknown content', () => {
  it('a pet carrying an unknown fear id gets a plain note instead of a crash', async () => {
    const { env, id, name } = await hatched();
    await runOp((c) => {
      const e = c.pets[id]!;
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...e, pet: { ...e.pet, genes: { ...e.pet.genes, fear: 250 } } } } } };
    });
    env.advance(TUNING.runawayAfterMs + 60_000);
    await runTick();
    navigate(`#/note/${id}`);
    render(<App />);
    expect(await screen.findByText(`${name} left a note.`)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Go looking in / })).toBeTruthy();
  });
});

describe('ShareScreen for a runaway', () => {
  it('refuses with "ran away"', async () => {
    const { env, id, name } = await hatched();
    env.advance(TUNING.runawayAfterMs + 60_000);
    await runTick();
    navigate(`#/share/${id}`);
    render(<App />);
    expect(await screen.findByText(`${name} ran away.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /copy/i })).toBeNull();
  });
});
