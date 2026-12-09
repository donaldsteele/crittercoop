import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import type { DiaryEntry } from '../../core/types';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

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

/** A coop whose first pet has exactly these diary entries, with the page for `hash(id)` open. */
async function open(diary: DiaryEntry[] | undefined, hash: (id: string) => string) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const c = coop.value!;
  const id = Object.keys(c.pets)[0]!;
  const e = c.pets[id]!;
  coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, diary } } } };
  navigate(hash(id));
  render(<App />);
  return { id, name: e.pet.name };
}

const at = (y: number, m: number, d: number): number => new Date(y, m, d, 12).getTime();

describe('pet page diary', () => {
  it('shows the 5 newest diary lines and "Read the whole diary"; no section without entries', async () => {
    const diary: DiaryEntry[] = Array.from({ length: 7 }, (_, i) => ({ at: at(2026, 10, 1 + i), k: 7, a: 4 }));
    diary[0] = { at: at(2026, 10, 1), k: 14 };
    const { id } = await open(diary, (i) => `#/pet/${i}`);
    expect(screen.getAllByText(/best friends/)).toHaveLength(5);
    expect(screen.queryByText('I started a diary today!')).toBeNull();
    expect(screen.getByRole('button', { name: 'Make a postcard' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Read the whole diary' }));
    expect(location.hash).toBe(`#/pet/${id}/diary`);
  });

  it('has no Diary section without entries, and Make a postcard goes to the postcard route', async () => {
    const { id } = await open(undefined, (i) => `#/pet/${i}`);
    expect(screen.queryByText('Diary')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Read the whole diary' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Make a postcard' }));
    expect(location.hash).toBe(`#/pet/${id}/postcard`);
    expect(screen.getByRole('heading', { name: /^Postcard of / })).toBeTruthy();
  });
});

describe('DiaryScreen', () => {
  it('groups by month, hides unknown kinds, and Postcard navigates with the index', async () => {
    const diary: DiaryEntry[] = [
      { at: at(2026, 10, 20), k: 14 },
      { at: at(2026, 11, 2), k: 2 },
      { at: at(2026, 11, 3), k: 40 },
      { at: at(2026, 11, 5), k: 7, a: 4 },
    ];
    const { id, name } = await open(diary, (i) => `#/pet/${i}/diary`);
    expect(screen.getByRole('heading', { name: `${name}'s diary` })).toBeTruthy();
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(heads).toEqual([
      new Date(at(2026, 11, 5)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      new Date(at(2026, 10, 20)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    ]);
    const buttons = screen.getAllByRole('button', { name: /^Postcard/ });
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0]!);
    expect(location.hash).toBe(`#/pet/${id}/postcard/3`);
  });

  it('says so when there is nothing to show', async () => {
    const { name } = await open([{ at: 1, k: 40 }], (i) => `#/pet/${i}/diary`);
    expect(screen.getByText(`Nothing in ${name}'s diary yet.`)).toBeTruthy();
  });

  it('shows the not-found line for an unknown pet', async () => {
    await open(undefined, () => '#/pet/nope/diary');
    expect(screen.getByText("That pet isn't here.")).toBeTruthy();
  });
});
