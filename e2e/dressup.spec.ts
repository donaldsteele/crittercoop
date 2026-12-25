import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { freshPage, onboard, openBackpack, openPet } from './helpers';

test.use({ viewport: { width: 360, height: 740 } });

const FIXTURE = 'tests/fixtures/save.m14.json';
type Entry = { pet: { name: string }; life: { place: string; away?: unknown; sleeping: boolean; needs: { energy: number }; lastPatAt?: number } };
type Save = { savedAt: number; coop: { pets: Record<string, Entry>; achievements?: Record<number, number>; tally?: Record<string, number> } };
const frozen = (): Save => JSON.parse(readFileSync(FIXTURE, 'utf8')) as Save;
const baseSave = frozen();
const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A fresh device whose clock reads 30 minutes after the fixture was saved, with `backup` restored through Settings. */
async function restored(browser: Browser, backup: ReturnType<typeof asBackup>): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.clock.install({ time: baseSave.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  return page;
}

/** The hat ids of every pet in the stored save, with bare pets left out. */
async function storedHats(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const q = indexedDB.open('crittercoop');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const save = await new Promise<{ coop: { pets: Record<string, { life: { hat?: number } }> } }>((res, rej) => {
      const q = db.transaction('save').objectStore('save').get('save');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    return Object.values(save.coop.pets).flatMap((e) => (e.life.hat === undefined ? [] : [e.life.hat]));
  });
}

test('choose a hat for a pet, keep it across a reload, and see it in the diary, offline', async ({ browser }) => {
  const page = await freshPage(browser);
  await onboard(page, 'Hat barn');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));

  await page.getByRole('button', { name: 'Choose a hat' }).click();
  await page.getByRole('button', { name: 'Party Hat' }).click();
  await expect(page.getByText('Hat: Party Hat')).toBeVisible();
  // The screen updates before the write lands: wait until the stored save has the hat, then reload.
  await expect.poll(() => storedHats(page)).toEqual([1]);
  await page.reload();
  await expect(page.getByText('Hat: Party Hat')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Diary' }).getByText('I tried on my new Party Hat!')).toBeVisible();
  expect(failed).toEqual([]);
});

test('an updated player gets one toast for the titles they already earned, and picks a coop title', async ({ browser }) => {
  const page = await restored(browser, asBackup(baseSave));
  await page.goto('/#/');
  await page.clock.fastForward('01:00'); // the next tick settles the titles this save already earned
  await expect(page.getByText(/^You've earned (a title|\d+ titles)! See/)).toHaveCount(1);
  await expect(page.getByText(/New title:/)).toHaveCount(0);
  await page.getByRole('button', { name: "I'm back" }).click(); // the fixture has the pet sitter on
  // and a trip report waiting, behind the news strip's Next news
  const report = page.getByRole('button', { name: /is back! See the report$/ });
  for (let i = 0; i < 5 && !(await report.isVisible()); i++) await page.getByRole('button', { name: 'Next news' }).click();
  await report.click();
  await page.getByRole('button', { name: 'Nice!' }).click();

  await page.goto('/#/journal/titles');
  const tabs = page.getByRole('link', { name: /^(Species|Recipes|Trinkets|Family|Titles)$/ });
  await expect(tabs).toHaveCount(5);
  const ys = await Promise.all((await tabs.all()).map(async (t) => (await t.boundingBox())!.y));
  expect(new Set(ys).size).toBe(1);
  await expect(page.getByText(/of 33 titles earned/)).toBeVisible();

  const use = page.getByRole('button', { name: 'Use this title' }).first();
  const name = await use.locator('xpath=ancestor::li[1]/strong').textContent();
  await use.click();
  await page.goto('/#/');
  await openBackpack(page);
  await expect(page.locator('.coop-title')).toHaveText(name!);
});

test('earning one new title shows its toast and pays the hat', async ({ browser }) => {
  const save = frozen();
  const earned: Record<number, number> = {};
  for (let id = 1; id <= 22; id++) if (id !== 4) earned[id] = save.savedAt;
  delete (save.coop as { sitter?: unknown }).sitter; // the fixture's pet sitter would freeze the pets
  save.coop.achievements = earned;
  save.coop.tally = { pat: 49 };
  const patted = Object.values(save.coop.pets).find((e) => e.life.place === 'coop' && !e.life.away);
  if (!patted) throw new Error('fixture has no pet in the Coop');
  patted.life.sleeping = false;
  patted.life.needs.energy = 100;
  delete patted.life.lastPatAt;

  const page = await restored(browser, asBackup(save));
  await page.goto('/#/');
  await openPet(page, patted.pet.name);
  await page.getByRole('button', { name: `Pat ${patted.pet.name}` }).click();
  await expect(page.getByText('New title: Gentle Paws! You got the Big Bow too!')).toBeVisible();
  await page.getByRole('button', { name: 'Choose a hat' }).click();
  await page.getByRole('button', { name: 'Big Bow' }).click();
  await expect(page.getByText('Hat: Big Bow')).toBeVisible();
});
