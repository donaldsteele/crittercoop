import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { pondDipAt } from '../src/core/worldGather';
import type { CoopState } from '../src/core/types';
import { sideScroll } from './comfort-checks';
import { onboard, openBackpack, openPets, openPlace } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });

type Save = { revision: number; savedAt: number; coop: CoopState };
const baseSave = JSON.parse(readFileSync('tests/fixtures/save.m20.json', 'utf8')) as Save;

/** save.m20.json with the sitter off: its pet sitter would freeze the pets. */
function gardenSave(): Save {
  const save = JSON.parse(JSON.stringify(baseSave)) as Save;
  delete (save.coop as Partial<CoopState>).sitter;
  return save;
}

const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A fresh UTC phone whose clock reads `time`. */
async function deviceAt(browser: Browser, time: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install({ time });
  return page;
}

/** Goes offline once the app is cached, as decorate.spec does: everything after this runs with no network. */
async function goOffline(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);
}

/** Onboards, then restores `save` from Settings. */
async function restored(page: Page, save: Save): Promise<void> {
  await onboard(page, 'Temp barn');
  await goOffline(page);
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(asBackup(save));
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  await page.goto('/#/');
}

/** The save as last written to IndexedDB. */
async function storedSave(page: Page): Promise<Save> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const q = indexedDB.open('crittercoop');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    return new Promise<Save>((res, rej) => {
      const q = db.transaction('save').objectStore('save').get('save');
      q.onsuccess = () => res(q.result as Save);
      q.onerror = () => rej(q.error);
    });
  });
}

const stashed = async (page: Page): Promise<number> =>
  Object.values((await storedSave(page)).coop.inventory).reduce((a, b) => a + b, 0);

const canvasOf = (page: Page) => page.locator('canvas.world-canvas');
const panelOf = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });
const statusOf = (panel: ReturnType<typeof panelOf>) => panel.locator('[role="status"]');

/** Taps the middle of a yard tile: the world is one CSS pixel per world pixel, offset by the camera the canvas reports. */
async function tapTile(page: Page, tx: number, ty: number): Promise<void> {
  const canvas = canvasOf(page);
  const cam = async (): Promise<{ x: number; y: number }> => {
    const [x, y] = (await canvas.getAttribute('data-camera'))!.split(',').map(Number);
    return { x: x!, y: y! };
  };
  // Still across a real 200 ms: a closing panel resizes the canvas a frame later, and the camera then eases to its new
  // place, so two quick equal readings can come before it moves.
  let before = await cam();
  await expect.poll(async () => {
    await page.waitForTimeout(200);
    const c = await cam();
    const same = c.x === before.x && c.y === before.y;
    before = c;
    return same;
  }).toBe(true);
  await canvas.click({ position: { x: tx * 32 + 16 - before.x, y: ty * 32 + 16 - before.y } });
}

test('the garden: pick a ripe bed, water a dry one and wait; a bush is searched once and grows back', async ({ browser }) => {
  const page = await deviceAt(browser, baseSave.savedAt + 60_000);
  await restored(page, gardenSave());

  // Places -> Garden opens bed 0, which is ripe.
  await openPlace(page, 'Garden');
  const bed = panelOf(page, 'Garden bed');
  await expect(bed).toBeVisible();
  await expect(bed.getByText('Ripe berries!')).toBeVisible();
  const before = await stashed(page);
  await bed.getByRole('button', { name: 'Pick', exact: true }).click();
  await expect(statusOf(bed)).toContainText('You gathered');
  await expect.poll(() => stashed(page)).toBe(before + 3);

  // Bed 1 is a tile to the right of bed 0: it has seeds and needs water. The open panel covers the bed, so close it first.
  await bed.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(bed).toBeHidden();
  await tapTile(page, 18, 15);
  await expect(bed.getByText('Seeds are in. They need water.')).toBeVisible();
  await bed.getByRole('button', { name: 'Water', exact: true }).click();
  await expect(bed.getByText(/^Growing\. Ripe in /)).toBeVisible();
  await page.clock.fastForward('01:00:00');
  await expect(bed.getByText('Ripe berries!')).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  // Bushes: the first ready bush gives food once, then is bare until it grows back.
  await openPlace(page, 'Bushes');
  const bush = panelOf(page, 'Bush');
  await expect(bush).toBeVisible();
  await bush.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(statusOf(bush)).toContainText('You gathered');
  // The clock runs on, so a few seconds may already have passed: 1 h 30 min, or 1 h 29 min.
  await expect(bush.getByText(/^Nothing left\. It grows back in 1 h (29|30) min\.$/)).toBeVisible();
});

test('the pond: cast, wait for the bite, reel in', async ({ browser }) => {
  const page = await deviceAt(browser, baseSave.savedAt + 60_000);
  await restored(page, gardenSave());
  await openPlace(page, 'Pond');
  const pond = panelOf(page, 'Pond');
  await pond.getByRole('button', { name: 'Cast', exact: true }).click();
  const castAt = Number(await pond.locator('[data-cast]').getAttribute('data-cast'));
  expect(castAt).toBeGreaterThan(0);
  const now = await page.evaluate(() => Date.now());
  await page.clock.fastForward(Math.max(1, pondDipAt(castAt) - now + 50));
  await expect(pond.getByText('A bite! Reel in now!')).toBeVisible();
  // The frozen test clock keeps the arrival toasts up over the panel's lower rows, so click without the hit test.
  await pond.getByRole('button', { name: 'Reel in', exact: true }).dispatchEvent('click');
  await expect(statusOf(pond)).toContainText('You gathered 1 ');
});

test('a scored game from a spot comes back to the yard; from the Kitchen it stays on the Kitchen', async ({ browser }) => {
  const page = await deviceAt(browser, baseSave.savedAt + 60_000);
  await restored(page, gardenSave());
  await openPlace(page, 'Garden');
  const bed = panelOf(page, 'Garden bed');
  await bed.getByRole('button', { name: 'Play Berry Patch', exact: true }).click();
  await expect(page).toHaveURL(/#\/kitchen\/berry-patch$/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(panelOf(page, 'Garden bed')).toBeVisible();

  // The Kitchen is the cooking pot now (v0.21.0): a game left to #/kitchen (its exit when not opened from a spot, as
  // after a reload) comes back to the yard at the pot, its panel open.
  await openBackpack(page);
  await page.getByRole('link', { name: 'Kitchen' }).or(page.getByRole('button', { name: 'Kitchen' })).first().click();
  await expect(panelOf(page, 'Cooking pot')).toBeVisible();
  await page.reload();
  await page.goto('/#/kitchen/berry-patch');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(panelOf(page, 'Cooking pot')).toBeVisible();
});

test('toss a ball from the pet panel, and the new panels fit at 360 px with Big text', async ({ browser }) => {
  const page = await deviceAt(browser, baseSave.savedAt + 60_000);
  const save = gardenSave();
  // Hush's needs in the fixture are a day old: bring them up to savedAt, so a ball toss is not too tiring.
  const hush = Object.values(save.coop.pets).find((e) => e.pet.name === 'Hush')!;
  hush.life.updatedAt = save.savedAt;
  await restored(page, save);
  const balls = async (): Promise<number> => (await storedSave(page)).coop.tally?.ball ?? 0;
  const start = await balls();
  await openPets(page);
  await page.locator('.pet-chip', { hasText: 'Hush' }).click();
  const toss = page.getByRole('button', { name: 'Toss a ball', exact: true });
  await expect(toss).toBeVisible();
  await toss.click();
  await expect.poll(balls).toBe(start + 1);

  await page.goto('/#/settings');
  const toggle = page.getByRole('button', { name: /^Big text: / });
  if ((await toggle.textContent())?.trim() !== 'Big text: on') await toggle.click();
  await expect(page.getByRole('button', { name: 'Big text: on' })).toBeVisible();
  await page.goto('/#/');
  await openPets(page);
  await page.locator('.pet-chip', { hasText: 'Hush' }).click();
  await expect(page.getByRole('button', { name: 'Toss a ball', exact: true })).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await openPlace(page, 'Cooking pot');
  await expect(panelOf(page, 'Cooking pot')).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
});
