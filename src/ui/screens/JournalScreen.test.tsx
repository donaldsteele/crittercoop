import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import m5Json from '../../../tests/fixtures/save.m5.json';
import { testEnv } from '../../core/env';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, createCoop, onboarding, replaceCoop, resetState, runOp, runTick } from '../state';

const m5 = JSON.parse(JSON.stringify(m5Json)) as { savedAt: number; coop: CoopState };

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

/** A fresh coop with its starter pet hatched. */
async function freshCoop() {
  const env = testEnv(m5.savedAt, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  return env;
}

/** The M5 save as the coop: species 1-6, 10 and 14 met, owl twice, recipe 2 (Wyrmlotl) found. */
async function m5Coop() {
  const env = await freshCoop();
  await replaceCoop(JSON.parse(JSON.stringify(m5.coop)) as CoopState);
  return env;
}

async function openJournal(hash = '#/journal') {
  render(<App />);
  await act(async () => navigate(hash));
}

describe('JournalScreen', () => {
  it('the species tab counts 8 of 20 and silhouettes the rest', async () => {
    await m5Coop();
    await openJournal();
    expect(screen.getByRole('heading', { name: 'Journal' })).toBeTruthy();
    expect(screen.getByText('Species found: 8 of 20')).toBeTruthy();
    const critters = screen.getByRole('list', { name: 'Critters' });
    const hybrids = screen.getByRole('list', { name: 'Hybrids' });
    expect(within(critters).getAllByRole('button')).toHaveLength(7);
    expect(within(hybrids).getAllByRole('button')).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: 'Undiscovered species' })).toHaveLength(12);
    expect(within(critters).getAllByText('???')).toHaveLength(5);
    expect(within(hybrids).getByRole('button', { name: 'Wyrmlotl' })).toBeTruthy();
  });

  it('a found species opens its details', async () => {
    await m5Coop();
    await openJournal();
    const owl = screen.getByRole('button', { name: 'Owl' });
    expect(owl.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(owl);
    const panel = screen.getByRole('region', { name: 'Owl details' });
    expect(owl.getAttribute('aria-expanded')).toBe('true');
    expect(within(panel).getByRole('heading', { name: 'Owl' })).toBeTruthy();
    expect(within(panel).getByText('Real')).toBeTruthy();
    expect(within(panel).getByText('Met so far: 2')).toBeTruthy();
    for (const stage of ['egg', 'baby', 'adult']) expect(within(panel).getByRole('img', { name: `Owl ${stage}` })).toBeTruthy();
    expect(within(panel).queryByText(/^Recipe:/)).toBeNull();
    // Tapping again closes it; one panel is open at a time.
    fireEvent.click(owl);
    expect(screen.queryByRole('region', { name: 'Owl details' })).toBeNull();
    fireEvent.click(owl);
    fireEvent.click(screen.getByRole('button', { name: 'Fox' }));
    expect(screen.queryByRole('region', { name: 'Owl details' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Fox details' })).toBeTruthy();
  });

  it("a hybrid's details show its recipe", async () => {
    await m5Coop();
    await openJournal();
    fireEvent.click(screen.getByRole('button', { name: 'Wyrmlotl' }));
    const panel = screen.getByRole('region', { name: 'Wyrmlotl details' });
    expect(within(panel).getByText('Hybrid')).toBeTruthy();
    expect(within(panel).getByText('Recipe: Axolotl + Baby Dragon')).toBeTruthy();
    // The panel opens under the Hybrids grid.
    expect(screen.getByRole('list', { name: 'Hybrids' }).nextElementSibling).toBe(panel);
  });

  it("a met hybrid whose recipe isn't found keeps it secret", async () => {
    await m5Coop();
    await runOp((c) => ({ ok: true, coop: { ...c, recipes: {} } }));
    await openJournal();
    fireEvent.click(screen.getByRole('button', { name: 'Wyrmlotl' }));
    expect(screen.getByText('Recipe: still secret')).toBeTruthy();
  });

  it('the hybrid hint shows only when no hybrid is found', async () => {
    const hint = 'Hybrids hatch from secret recipes. Try combining two adults.';
    await freshCoop();
    await openJournal();
    expect(screen.getByText(hint)).toBeTruthy();
    cleanup();
    await replaceCoop(JSON.parse(JSON.stringify(m5.coop)) as CoopState);
    await openJournal();
    expect(screen.queryByText(hint)).toBeNull();
  });

  it('the recipes tab', async () => {
    await m5Coop();
    await openJournal('#/journal/recipes');
    expect(screen.getByText('Secret recipes found: 1 of 8')).toBeTruthy();
    const rows = within(screen.getByRole('list', { name: 'Secret recipes' })).getAllByRole('listitem');
    expect(rows).toHaveLength(8);
    expect(rows[1]!.textContent).toContain('Axolotl + Baby Dragon = Wyrmlotl');
    expect(within(rows[1]!).getByText(`Found ${new Date(m5.coop.recipes![2]!).toLocaleDateString()}`)).toBeTruthy();
    expect(screen.getAllByText('??? + ??? = ???')).toHaveLength(7);
  });

  it('the trinkets tab', async () => {
    await m5Coop();
    await runOp((c) => ({ ok: true, coop: { ...c, trinkets: { 1: 3 } } }));
    await openJournal('#/journal/trinkets');
    expect(screen.getByText('Trinkets found: 1 of 16')).toBeTruthy();
    expect(screen.getByText('Acorn Cap (3)')).toBeTruthy();
    const places = screen.getAllByRole('heading', { level: 3 });
    expect(places.map((h) => h.textContent)).toEqual(['Mossy Woods', 'Crystal Caves', 'Cloud Peaks', 'Sunken Shore']);
    const unfound = screen.getAllByText('???');
    expect(unfound).toHaveLength(15);
    for (const el of unfound) expect(el.classList.contains('unfound')).toBe(true);
  });

  it('the family tab lists your pets', async () => {
    await m5Coop();
    await openJournal('#/journal/family');
    expect(screen.getByRole('heading', { name: 'Journal' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your pets' })).toBeTruthy();
  });

  it('the tab row marks the current tab, and the navbar marks Coop on every journal tab', async () => {
    await m5Coop();
    await openJournal();
    const tabs = screen.getByRole('navigation', { name: 'Journal sections' });
    const names = ['Species', 'Recipes', 'Trinkets', 'Family'];
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual(names);
    for (const [i, hash] of ['#/journal', '#/journal/recipes', '#/journal/trinkets', '#/journal/family', '#/journal/family/5ea15ea1'].entries()) {
      await act(async () => navigate(hash));
      const current = within(tabs).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
      expect(current.map((a) => a.textContent)).toEqual([names[Math.min(i, 3)]]);
      const nav = document.querySelector('.navbar')!;
      expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Coop', 'Meadow', 'Adopt', 'Settings']);
      expect(within(nav as HTMLElement).getByRole('link', { name: 'Coop' }).getAttribute('aria-current')).toBe('page');
    }
  });

  it('the Coop header opens the Journal', async () => {
    await m5Coop();
    render(<App />);
    const link = screen.getByRole('link', { name: 'Journal' });
    expect(link.closest('header')).toBeTruthy();
    expect(link.getAttribute('href')).toBe('#/journal');
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Journal' })).toBeTruthy());
  });
});
