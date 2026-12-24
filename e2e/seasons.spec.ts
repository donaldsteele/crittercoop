import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { sideScroll } from './comfort-checks';
import { onboard } from './helpers';

test.use({ viewport: { width: 360, height: 740 } });

const FIXTURE = 'tests/fixtures/save.m16.json';
type Entry = { pet: { name: string }; life: { place: string; away?: unknown; sleeping: boolean; needs: { hunger: number; fun: number; energy: number } } };
type Save = { savedAt: number; coop: { pets: Record<string, Entry>; season?: number } };
const baseSave = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Save;
const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A fresh UTC device whose clock reads `time`. */
async function deviceAt(browser: Browser, time: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install({ time });
  return page;
}

/** The m16 save with the sitter gone and Rowan fed, fun and rested, restored into a device at the fixture's date plus 30 minutes. */
async function restoredRowan(browser: Browser, season?: number): Promise<Page> {
  const save = JSON.parse(JSON.stringify(baseSave)) as Save;
  delete (save.coop as { sitter?: unknown }).sitter; // the fixture's pet sitter would freeze the pets
  const rowan = Object.values(save.coop.pets).find((e) => e.pet.name === 'Rowan');
  if (!rowan) throw new Error('fixture has no Rowan');
  rowan.life.needs = { hunger: 100, fun: 100, energy: 100 };
  rowan.life.sleeping = false;
  if (season !== undefined) save.coop.season = season;
  const page = await deviceAt(browser, baseSave.savedAt + 30 * 60_000); // 2026-03-20, spring in the north
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(asBackup(save));
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  return page;
}

test('the Seasons setting picks the hemisphere or turns seasons off, and the Kitchen names the food in season', async ({ browser }) => {
  const page = await deviceAt(browser, Date.UTC(2026, 11, 23, 12)); // Wed 2026-12-23
  await onboard(page, 'Season barn');
  await page.goto('/#/settings');
  await expect(page.getByRole('button', { name: 'Northern' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText("It's winter at the coop.")).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await page.goto('/#/kitchen');
  await expect(page.getByText('In season: Chestnut')).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Southern' }).click();
  await expect(page.getByText("It's summer at the coop.")).toBeVisible();
  await page.goto('/#/kitchen');
  await expect(page.getByText('In season: Watermelon')).toBeVisible();

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Off', exact: true }).click();
  await expect(page.getByText(/^Seasons are off/)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => { // the save is written a moment after the screen updates
    const db = await new Promise<IDBDatabase>((res) => { const q = indexedDB.open('crittercoop'); q.onsuccess = () => res(q.result); });
    const s = await new Promise<{ coop: { settings: { seasons?: { off?: boolean } } } } | undefined>((res) => { const q = db.transaction('save').objectStore('save').get('save'); q.onsuccess = () => res(q.result); });
    return s?.coop.settings.seasons?.off;
  })).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('the Old Orchard shows the food in season, and a spring trip tells its spring story', async ({ browser }) => {
  const page = await restoredRowan(browser);
  await page.goto('/#/');
  await page.locator('.pet-chip', { hasText: 'Rowan' }).click();
  await page.getByRole('button', { name: 'Quest' }).click();
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Old Orchard' }) });
  await expect(card.getByText('30 min')).toBeVisible();
  await expect(card.getByText('In season: Strawberry')).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Go to Old Orchard' }).click();
  await expect(page).toHaveURL(/#\/pet\//);
  await page.clock.fastForward('31:00');
  const back = page.getByRole('heading', { name: 'Rowan is back!' });
  // Rowan's older, unread Sunken Shore report waits first (restored from the fixture); put each away until the Orchard one shows.
  while (!(await page.locator('.report-card').getByText('Old Orchard', { exact: true }).isVisible())) {
    await expect(back).toBeVisible();
    await page.getByRole('button', { name: 'Nice!' }).click();
  }
  await expect(page.locator('.report-card').getByText('Rowan danced under the apple blossom.')).toBeVisible();
});

test('a new season writes one diary line, once, even after a reload', async ({ browser }) => {
  const page = await restoredRowan(browser, 4); // saved in winter, now it is spring
  await page.goto('/#/');
  await page.locator('.pet-chip', { hasText: 'Rowan' }).click();
  await page.clock.fastForward('01:00'); // a tick notes the new season
  const diary = page.getByRole('region', { name: 'Diary' });
  await expect(diary.getByText('The blossoms are out!')).toHaveCount(1);
  await page.reload();
  await expect(diary.getByText('The blossoms are out!')).toHaveCount(1);
});
