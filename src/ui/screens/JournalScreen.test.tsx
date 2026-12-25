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
import { diaryDate } from '../diaryText';
import { boot, coop, createCoop, onboarding, replaceCoop, resetState, runOp, runTick } from '../state';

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
    expect(screen.getByText('Trinkets found: 1 of 20')).toBeTruthy();
    expect(screen.getByText('Acorn Cap (3)')).toBeTruthy();
    expect(screen.getAllByText('Gets hungry slower')).toHaveLength(1);
    expect(screen.queryByText('Lucky on trips')).toBeNull();
    const places = screen.getAllByRole('heading', { level: 3 });
    expect(places.map((h) => h.textContent)).toEqual(['Mossy Woods', 'Crystal Caves', 'Cloud Peaks', 'Sunken Shore', 'Old Orchard']);
    const unfound = screen.getAllByText('???');
    expect(unfound).toHaveLength(19);
    for (const el of unfound) expect(el.classList.contains('unfound')).toBe(true);
  });

  it('the family list shows every pet, Coop first', async () => {
    await m5Coop();
    await openJournal('#/journal/family');
    expect(screen.getByRole('heading', { name: 'Journal' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your pets' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Your pets' });
    const buttons = within(list).getAllByRole('button');
    // The Coop's pets by name, then the Meadow's by name; each button names its pet and species.
    const coopNames = Object.values(coop.value!.pets).filter((e) => e.life.place === 'coop').map((e) => e.pet.name).sort((a, b) => a.localeCompare(b));
    expect(coopNames).toEqual(expect.arrayContaining(['Cinder', 'Hoot', 'Sorrel']));
    const meadow = ['Button', 'Ember', 'Frill', 'Sesame', 'Umber', 'Wib', 'Yarrow'];
    expect(buttons.map((b) => b.querySelector('.family-pet-name')!.textContent)).toEqual([...coopNames, ...meadow]);
    expect(buttons[buttons.length - 1]!.textContent).toContain('Yarrow');
    expect(buttons[buttons.length - 1]!.textContent).toContain('Slime');
    fireEvent.click(within(list).getByRole('button', { name: /^Umber/ }));
    await waitFor(() => expect(location.hash).toBe('#/journal/family/504e24fe'));
    expect(screen.getByRole('heading', { name: "Umber's family" })).toBeTruthy();
  });

  it('with no pets the family list says so', async () => {
    await m5Coop();
    await runOp((c) => ({ ok: true, coop: { ...c, pets: {} } }));
    await openJournal('#/journal/family');
    expect(screen.getByText('No pets yet.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Your pets' })).toBeNull();
  });

  it("a two-parent pet's tree shows both parents", async () => {
    await m5Coop();
    // Sorrel, given Hoot (owl) and Frill (axolotl) as parents; both are in the registry and both are your wild pets.
    await runOp((c) => {
      const id = Object.keys(c.pets).find((k) => c.pets[k]!.pet.name === 'Sorrel')!;
      const entry = c.pets[id]!;
      const lineage = [{ shortId: '5ea15ea1', speciesId: 2, name: 'Hoot' }, { shortId: '5a0a5a0a', speciesId: 3, name: 'Frill' }];
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...entry, pet: { ...entry.pet, lineage } } } } };
    });
    await openJournal('#/journal/family/5f0c5f0c');
    expect(screen.getByRole('heading', { name: "Sorrel's family" })).toBeTruthy();
    const root = screen.getByRole('group', { name: 'Sorrel, Fox' });
    expect(within(root).getByText('Yours')).toBeTruthy();
    const parents = screen.getByRole('list', { name: 'Parents' });
    const links = within(parents).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(['Hoot, Owl', 'Frill, Axolotl']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/journal/family/5ea15ea1', '#/journal/family/5a0a5a0a']);
    for (const a of links) expect(within(a).getByText('Yours')).toBeTruthy();
    // Both parents hatched from wild eggs, so there is no Grandparents row.
    expect(screen.queryByRole('heading', { name: 'Grandparents' })).toBeNull();
    expect(screen.queryByText('Hatched from a wild egg.')).toBeNull();
    expect(screen.getByRole('link', { name: 'All family trees' }).getAttribute('href')).toBe('#/journal/family');
  });

  it('a wild pet says so', async () => {
    await m5Coop();
    await openJournal('#/journal/family/5f0c5f0c');
    expect(screen.getByRole('heading', { name: "Sorrel's family" })).toBeTruthy();
    expect(screen.getByText('Hatched from a wild egg.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Parents' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Grandparents' })).toBeNull();
  });

  it('an ancestor with no known parents shows Unknown', async () => {
    await m5Coop();
    // Yarrow's parents: Button (a registry entry with no parents) and a short ID the registry doesn't hold.
    await runOp((c) => {
      const id = Object.keys(c.pets).find((k) => c.pets[k]!.pet.name === 'Yarrow')!;
      const entry = c.pets[id]!;
      const lineage = [...entry.pet.lineage, { shortId: 'deadbeef', speciesId: 1, name: 'Ghost' }];
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...entry, pet: { ...entry.pet, lineage } } } } };
    });
    await openJournal('#/journal/family/be059b51');
    const parents = screen.getByRole('list', { name: 'Parents' });
    const button = within(parents).getByRole('link', { name: 'Button, Mossling' });
    expect(within(button).queryByText('Yours')).toBeNull();
    // The missing entry is an Unknown card, not a link.
    const unknown = within(parents).getByRole('img', { name: 'Unknown' });
    expect(unknown.closest('a')).toBeNull();
    expect(within(parents).queryByText('Ghost')).toBeNull();
    // Button's parents aren't known: the Grandparents row shows one Unknown under Button's name.
    expect(screen.getByRole('heading', { name: 'Grandparents' })).toBeTruthy();
    const group = screen.getByRole('list', { name: "Button's parents" });
    expect(within(group).getAllByRole('img', { name: 'Unknown' })).toHaveLength(1);
    expect(within(group).queryByRole('link')).toBeNull();
  });

  it('four grandparents sit under their parents, and an unknown species is named so', async () => {
    await m5Coop();
    // Sorrel's parents are Umber (Ember × Wib) and Yarrow (Button × Zed, a species this app doesn't know).
    await runOp((c) => {
      const byName = (n: string) => Object.keys(c.pets).find((k) => c.pets[k]!.pet.name === n)!;
      const sorrel = c.pets[byName('Sorrel')]!;
      const yarrow = c.pets[byName('Yarrow')]!;
      const pets = {
        ...c.pets,
        [sorrel.pet.id]: { ...sorrel, pet: { ...sorrel.pet, lineage: [{ shortId: '504e24fe', speciesId: 14, name: 'Umber' }, { shortId: 'be059b51', speciesId: 5, name: 'Yarrow' }] } },
        [yarrow.pet.id]: { ...yarrow, pet: { ...yarrow.pet, lineage: [...yarrow.pet.lineage, { shortId: 'abcd0001', speciesId: 99, name: 'Zed' }] } },
      };
      const registry = { ...c.registry, abcd0001: { shortId: 'abcd0001', name: 'Zed', speciesId: 99, parents: [] } };
      return { ok: true, coop: { ...c, pets, registry } };
    });
    await openJournal('#/journal/family/5f0c5f0c');
    const parents = within(screen.getByRole('list', { name: 'Parents' })).getAllByRole('link');
    expect(parents.map((a) => a.getAttribute('aria-label'))).toEqual(['Umber, Wyrmlotl', 'Yarrow, Slime']);
    const umber = within(screen.getByRole('list', { name: "Umber's parents" })).getAllByRole('link');
    expect(umber.map((a) => a.getAttribute('aria-label'))).toEqual(['Ember, Baby Dragon', 'Wib, Axolotl']);
    const yarrow = within(screen.getByRole('list', { name: "Yarrow's parents" })).getAllByRole('link');
    expect(yarrow.map((a) => a.getAttribute('aria-label'))).toEqual(['Button, Mossling', 'Zed, Unknown species']);
    expect(within(yarrow[1]!).getByText('Unknown species')).toBeTruthy();
  });

  it('tapping a parent re-roots the tree', async () => {
    await m5Coop();
    await openJournal('#/journal/family/504e24fe');
    expect(screen.getByRole('heading', { name: "Umber's family" })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Ember, Baby Dragon' }));
    await waitFor(() => expect(location.hash).toBe('#/journal/family/5d4a5d4a'));
    const heading = screen.getByRole('heading', { name: "Ember's family" });
    expect(screen.queryByRole('heading', { name: "Umber's family" })).toBeNull();
    expect(screen.getByText('Hatched from a wild egg.')).toBeTruthy();
    // Focus moves to the new heading, since the tapped link is gone.
    expect(document.activeElement).toBe(heading);
  });

  it('an unknown focus shows the not-in-journal text', async () => {
    await m5Coop();
    await openJournal('#/journal/family/zzzzzzzz');
    expect(screen.getByText("This pet isn't in your Journal.")).toBeTruthy();
    const back = screen.getByRole('link', { name: 'All family trees' });
    expect(back.getAttribute('href')).toBe('#/journal/family');
    fireEvent.click(back);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your pets' })).toBeTruthy());
  });

  it('the tab row marks the current tab, and the navbar marks Coop on every journal tab', async () => {
    await m5Coop();
    await openJournal();
    const tabs = screen.getByRole('navigation', { name: 'Journal sections' });
    const names = ['Species', 'Recipes', 'Trinkets', 'Family', 'Titles'];
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual(names);
    for (const [i, hash] of ['#/journal', '#/journal/recipes', '#/journal/trinkets', '#/journal/family', '#/journal/family/5ea15ea1', '#/journal/titles'].entries()) {
      await act(async () => navigate(hash));
      const current = within(tabs).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
      expect(current.map((a) => a.textContent)).toEqual([names[i === 4 ? 3 : Math.min(i, 4)]]);
      const nav = document.querySelector('.navbar')!;
      expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Yard', 'Backpack']);
      expect(within(nav as HTMLElement).getByRole('link', { name: 'Backpack' }).getAttribute('aria-current')).toBe('page');
    }
  });

  it('the backpack opens the Journal', async () => {
    await m5Coop();
    // Its own hashchange lands first, so it cannot undo the tap's in-memory switch.
    const arrived = new Promise<void>((r) => window.addEventListener('hashchange', () => r(), { once: true }));
    await openJournal('#/backpack');
    await arrived;
    const link = screen.getByRole('link', { name: 'Journal' });
    expect(link.closest('.world-panel')).toBeTruthy();
    expect(link.getAttribute('href')).toBe('#/journal');
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Journal' })).toBeTruthy());
  });

  /** The M5 coop with two titles earned (Medal Winner, Game Fan) and 20 pats toward Gentle Paws. */
  async function titlesCoop() {
    await m5Coop();
    const at = Date.UTC(2026, 11, 20, 12);
    await replaceCoop({ ...JSON.parse(JSON.stringify(m5.coop)), achievements: { 1: at, 2: at }, tally: { pat: 20 } } as CoopState);
    return at;
  }

  it('Journal shows five tabs; Titles lists 33 rows in six groups with progress, earned dates and hat rewards', async () => {
    const at = await titlesCoop();
    await openJournal('#/journal/titles');
    const tabs = screen.getByRole('navigation', { name: 'Journal sections' });
    expect(within(tabs).getAllByRole('link')).toHaveLength(5);
    expect(screen.getByText('2 of 33 titles earned')).toBeTruthy();
    expect(screen.getByText('Your title: none')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Play', 'Care', 'Trips', 'Kitchen', 'Spars', 'Friends']);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(33);
    const paws = rows.find((r) => r.textContent?.includes('Gentle Paws'))!;
    expect(paws.textContent).toContain('Pat your pets 50 times');
    expect(paws.textContent).toContain('20 / 50');
    expect(paws.textContent).toContain('Unlocks the Big Bow');
    expect(paws.querySelector('canvas')).not.toBeNull();
    expect(within(paws).queryByRole('button')).toBeNull();
    const medal = rows.find((r) => r.textContent?.includes('Medal Winner'))!;
    expect(medal.textContent).toContain(`Earned ${diaryDate(at)}`);
    expect(within(medal).getByRole('button', { name: 'Use this title' })).toBeTruthy();
  });

  it('the titles wall shows "Unlocks the Picnic Rug" on Picnic Chef', async () => {
    await titlesCoop();
    await openJournal('#/journal/titles');
    const rows = screen.getAllByRole('listitem');
    const chef = rows.find((r) => r.textContent?.includes('Picnic Chef'))!;
    expect(chef.textContent).toContain('Unlocks the Picnic Rug');
    expect(chef.querySelector('canvas.decor-icon')).not.toBeNull();
    const planner = rows.find((r) => r.textContent?.includes('Party Planner'))!;
    expect(planner.textContent).toContain('Unlocks the Pennant String');
    const medal = rows.find((r) => r.textContent?.includes('Medal Winner'))!;
    expect(medal.textContent).not.toContain('Unlocks');
  });

  it('Use this title sets the coop title (pressed) and No title clears it', async () => {
    await titlesCoop();
    await openJournal('#/journal/titles');
    const rows = screen.getAllByRole('listitem');
    const medal = rows.find((r) => r.textContent?.includes('Medal Winner'))!;
    const use = within(medal).getByRole('button', { name: 'Use this title' });
    expect(use.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { fireEvent.click(use); });
    await waitFor(() => expect(coop.value!.title).toBe(1));
    expect(within(medal).getByRole('button', { name: 'Use this title' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Your title: Medal Winner')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "No title" })); });
    await waitFor(() => expect(coop.value!.title).toBeUndefined());
    expect(screen.getByText('Your title: none')).toBeTruthy();
  });
});

describe('JournalScreen seasons', () => {
  it('Trinkets tab lists the Old Orchard group; an unfound Tiny Mitten row says "Found in winter"', async () => {
    await freshCoop();
    await runOp((c) => ({ ok: true, coop: { ...c, trinkets: { 17: 1 } } }));
    await openJournal('#/journal/trinkets');
    expect(screen.getByRole('heading', { name: 'Old Orchard' })).toBeTruthy();
    expect(screen.getByText('Trinkets found: 1 of 20')).toBeTruthy();
    const rows = within(document.querySelector<HTMLElement>('.journal-place:last-of-type')!).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0]!.textContent).not.toContain('Found in');
    expect(rows[3]!.textContent).toContain('Found in winter');
    expect(rows[1]!.textContent).toContain('Found in summer');
    expect(rows[1]!.classList.contains('unfound')).toBe(true);
  });
});
