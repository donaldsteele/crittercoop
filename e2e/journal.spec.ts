import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { onboard } from './helpers';

const save = JSON.parse(readFileSync('tests/fixtures/save.m5.json', 'utf8')) as {
  savedAt: number;
  coop: { registry: Record<string, { shortId: string; name: string; speciesId: number; parents: string[] }> };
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

  // The Journal opens from a button in the Coop header, next to Sound, at least 44 px tall.
  await page.goto('/#/');
  const open = page.locator('header').getByRole('link', { name: 'Journal' });
  await expect(open).toBeVisible();
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open.click();
  await expect(page).toHaveURL(/#\/journal$/);
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await expect(page.locator('.navbar a[aria-current="page"]')).toHaveText('Coop');

  // Every species discovered, so the longest names are on the tiles.
  await restore(page);
  for (const hash of ['#/journal', '#/journal/recipes', '#/journal/trinkets', '#/journal/family']) {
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
