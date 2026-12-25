import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { onboard, openBackpack } from './helpers';

const save = JSON.parse(readFileSync('tests/fixtures/save.m5.json', 'utf8')) as {
  savedAt: number;
  coop: {
    registry: Record<string, { shortId: string; name: string; speciesId: number; parents: string[] }>;
    pets: Record<string, { pet: { name: string } }>;
    eggs: { parents: { ref: { name: string } }[] }[];
  };
};

/** The M5 save with a registry entry for every species 1-20, so every tile shows its name. */
function everySpeciesBackup() {
  const registry = { ...save.coop.registry };
  for (let id = 1; id <= 20; id++) {
    const shortId = `0000${String(id).padStart(4, '0')}`;
    registry[shortId] = { shortId, name: `Met ${id}`, speciesId: id, parents: [] };
  }
  const body = { app: 'crittercoop', ...save, coop: { ...save.coop, registry } };
  return { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(body)) };
}

async function restore(page: Page): Promise<void> {
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(everySpeciesBackup());
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
}

test('the journal fits a 320 px screen', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await context.newPage();
  await page.clock.install({ time: save.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');

  // The Journal opens from a link in the backpack, at least 44 px tall.
  await page.goto('/#/');
  await openBackpack(page);
  const open = page.locator('.backpack').getByRole('link', { name: 'Journal' });
  await expect(open).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open.click();
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await expect(page.locator('.navbar a[aria-current="page"]')).toHaveText('Backpack');

  // Every species discovered, so the longest names are on the tiles.
  await restore(page);
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Oak barn' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const hash of ['#/journal', '#/journal/recipes', '#/journal/trinkets', '#/journal/family', '#/journal/titles', '#/journal/family/504e24fe']) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
    for (const link of await page.getByRole('navigation', { name: 'Journal sections' }).getByRole('link').all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }

  await page.goto('/#/journal');
  await expect(page.getByText('Species found: 20 of 20')).toBeVisible();
  const tiles = await page.locator('.journal-tile').all();
  expect(tiles).toHaveLength(20);
  for (const tile of tiles) {
    expect((await tile.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // A long name may wrap to two lines but is never cut off.
    const label = tile.locator('.journal-tile-name');
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  }
  await page.getByRole('button', { name: 'Thistlehog' }).click();
  await expect(page.getByRole('region', { name: 'Thistlehog details' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await context.close();
});

test("the journal works offline and shows a combined pet's parents", async ({ browser }) => {
  // 1. A fresh device 30 minutes after the M5 save, which is then restored.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: save.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save })) };
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  // 5. The owl × axolotl egg was due 8 minutes after savedAt, so it hatches on the first tick after the restore,
  //    and the Coop shows the unseen hatch. (The reload below would drop an unseen toast, so it is checked here.)
  await page.goto('/#/');
  await expect(page.getByRole('status').filter({ hasText: /hatched!/ })).toBeVisible();

  // 2. Once the service worker has cached the app, go offline and reload.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oak barn' })).toBeVisible();

  // 3. The Journal opens from the backpack (PF1).
  await openBackpack(page);
  await page.locator('.backpack').getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByText('Species found: 8 of 20')).toBeVisible();
  await page.getByRole('button', { name: 'Wyrmlotl' }).click();
  await expect(page.getByText('Recipe: Axolotl + Baby Dragon')).toBeVisible();

  // 4. The Recipes tab.
  await page.getByRole('navigation', { name: 'Journal sections' }).getByRole('link', { name: 'Recipes' }).click();
  await expect(page.getByText('Secret recipes found: 1 of 8')).toBeVisible();
  await expect(page.getByText('Axolotl + Baby Dragon = Wyrmlotl')).toBeVisible();

  // 6. The Family tab: the hatchling is the one pet the fixture doesn't hold (PF13).
  await page.getByRole('navigation', { name: 'Journal sections' }).getByRole('link', { name: 'Family' }).click();
  const list = page.getByRole('list', { name: 'Your pets' });
  await expect(list.getByRole('button')).toHaveCount(Object.keys(save.coop.pets).length + 1);
  const fixtureNames = new Set(Object.values(save.coop.pets).map((e) => e.pet.name));
  const names = await list.locator('.family-pet-name').allTextContents();
  const hatchling = names.filter((n) => !fixtureNames.has(n));
  expect(hatchling).toHaveLength(1);
  await list.getByRole('button', { name: new RegExp(`^${hatchling[0]} `) }).click();
  await expect(page.getByRole('heading', { name: `${hatchling[0]}'s family` })).toBeVisible();
  const [mum, dad] = save.coop.eggs[0]!.parents.map((p) => p.ref.name);
  const parents = page.getByRole('list', { name: 'Parents' });
  await expect(parents.getByRole('link', { name: new RegExp(`^${mum!}, `) })).toBeVisible();
  await expect(parents.getByRole('link', { name: new RegExp(`^${dad!}, `) })).toBeVisible();
  await parents.getByRole('link', { name: new RegExp(`^${mum!}, `) }).click();
  await expect(page.getByRole('heading', { name: `${mum!}'s family` })).toBeVisible();

  // 7. Nothing was fetched from the network.
  expect(failed).toEqual([]);
  await context.close();
});
