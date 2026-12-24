import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { feedAllIds } from '../src/core/feedAll';
import { advance } from '../src/core/needs';
import type { CoopState } from '../src/core/types';
import { BACKPACK_LINKS } from '../src/ui/backpackText';
import { sideScroll } from './comfort-checks';
import { nameCoopAndHatch, onboard, openBackpack, openPlace } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });

type Save = { revision: number; savedAt: number; coop: CoopState };
const baseSave = JSON.parse(readFileSync('tests/fixtures/save.m19.json', 'utf8')) as Save;

/** save.m19.json with the sitter off and no keeper: the creator is due again. */
function keeperless(): Save {
  const save = JSON.parse(JSON.stringify(baseSave)) as Save;
  const coop = save.coop as Partial<CoopState>;
  delete coop.sitter; // the fixture's pet sitter would freeze the pets
  delete coop.keeper;
  delete coop.keeperAsked; // asked on the fixture's own day, which is still today at savedAt + 6 h
  return save;
}

const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A fresh UTC phone whose clock reads `time` (now when left out). */
async function deviceAt(browser: Browser, time?: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install(time === undefined ? undefined : { time });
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

const canvasOf = (page: Page) => page.locator('canvas.world-canvas');
const keeperAt = async (page: Page): Promise<{ tx: number; ty: number }> => {
  const [tx, ty] = (await canvasOf(page).getAttribute('data-keeper'))!.split(',').map(Number);
  return { tx: tx!, ty: ty! };
};
const creator = (page: Page) => page.getByRole('heading', { name: 'Make your keeper' });
const feedText = (n: number): string => `Fed ${n} ${n === 1 ? 'pet' : 'pets'} some Chow.`;

test('walking the yard by tap and by keys, and Places takes the keeper to the nest', async ({ browser }) => {
  const page = await deviceAt(browser);
  await onboard(page, 'Walk barn');
  await goOffline(page);
  await page.goto('/#/');
  const canvas = canvasOf(page);
  await expect(canvas).toHaveAttribute('aria-label', /^The yard/);
  await expect(canvas).toHaveAttribute('data-keeper', /^\d+,\d+$/);
  const start = await keeperAt(page);

  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2 + 96, y: box.height / 2 } });
  await expect(canvas).toHaveAttribute('data-keeper', `${start.tx + 3},${start.ty}`);

  await canvas.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(canvas).toHaveAttribute('data-keeper', `${start.tx + 2},${start.ty}`);
  await page.keyboard.press('ArrowLeft');
  await expect(canvas).toHaveAttribute('data-keeper', `${start.tx + 1},${start.ty}`);

  await openPlace(page, 'Nest');
  await expect(canvas).toHaveAttribute('aria-label', /You are by the nest/);
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
});

test('the keeper creator after the greeting, and changing the look in Settings', async ({ browser }) => {
  const page = await deviceAt(browser);
  await page.goto('/');
  await nameCoopAndHatch(page, 'Look barn');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(creator(page)).toBeVisible();
  for (const option of ['Curly', 'Ginger', 'Teal']) await page.getByRole('radio', { name: option, exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page).toHaveURL(/#\/pet\//);
  await expect.poll(async () => (await storedSave(page)).coop.keeper).toEqual({ skin: 1, hair: 2, hairColor: 2, shirt: 1 });

  await goOffline(page);
  await page.goto('/#/settings');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your keeper' })).toBeVisible();
  await page.getByRole('button', { name: 'Change how you look', exact: true }).click();
  await page.getByRole('radio', { name: 'Rose', exact: true }).click();
  await page.locator('.keeper-creator').getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(async () => (await storedSave(page)).coop.keeper?.shirt).toBe(0);
});

test('Feed all feeds every hungry, awake pet with Chow, beside the creator, which Later puts off for the day', async ({ browser }) => {
  const page = await deviceAt(browser, baseSave.savedAt + 6 * 3_600_000);
  await restored(page, keeperless());
  await page.goto('/#/');
  await expect(creator(page)).toBeVisible();

  // The clock stands still from here, so the stored save says exactly who Feed all will feed.
  const t = (await page.evaluate(() => Date.now())) + 1000;
  await page.clock.pauseAt(t);
  let before = await storedSave(page);
  await expect.poll(async () => (await storedSave(page)).revision).toBe(before.revision);
  before = await storedSave(page);
  const ids = feedAllIds(before.coop, t);
  expect(ids.length).toBeGreaterThan(0);

  const feedAll = page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Feed all', exact: true });
  const status = page.locator('.world-status');
  await feedAll.click();
  await expect(status).toHaveText(feedText(ids.length));
  await expect(status).toBeVisible(); // over the canvas, not under it
  await expect.poll(async () => (await storedSave(page)).revision).toBeGreaterThan(before.revision);
  let after = await storedSave(page);
  for (const id of ids) expect(after.coop.pets[id]!.life.needs.hunger, id).toBeGreaterThan(advance(before.coop.pets[id]!, t).life.needs.hunger);
  expect(after.coop.inventory).toEqual(before.coop.inventory);

  // One Chow is 30 Hunger, so a very hungry pet takes a few presses; once no one is left the line says so.
  for (let i = 0; i < 5; i++) {
    const more = feedAllIds(after.coop, t);
    if (more.length === 0) break;
    const rev = after.revision;
    await feedAll.click();
    await expect(status).toHaveText(feedText(more.length));
    await expect.poll(async () => (await storedSave(page)).revision).toBeGreaterThan(rev);
    after = await storedSave(page);
  }
  expect(feedAllIds(after.coop, t)).toEqual([]);
  await feedAll.click();
  await expect(status).toHaveText('No one is hungry and awake right now.');

  // Feed all never puts the creator off; Later does, for the rest of the day.
  await expect(creator(page)).toBeVisible();
  await page.clock.resume();
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  await expect(creator(page)).toHaveCount(0);
  await expect.poll(async () => (await storedSave(page)).coop.keeperAsked).toBeDefined();
  await page.reload();
  await expect(canvasOf(page)).toBeVisible();
  await expect(creator(page)).toHaveCount(0);

  await page.clock.fastForward('24:00:00');
  await page.reload();
  await expect(creator(page)).toBeVisible();
});

test('the backpack: the coop, its links and the Pantry; Journal and Kitchen open in place', async ({ browser }) => {
  const page = await deviceAt(browser);
  await onboard(page, 'Pack barn');
  await goOffline(page);
  await page.goto('/#/');
  await expect(canvasOf(page)).toBeVisible();
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));

  await openBackpack(page);
  const pack = page.getByRole('region', { name: 'Backpack' });
  await expect(pack.getByText('Pack barn', { exact: true })).toBeVisible();
  await expect(pack.getByText('1/4 pets', { exact: true })).toBeVisible();
  expect(BACKPACK_LINKS).toHaveLength(9);
  for (const l of BACKPACK_LINKS) await expect(pack.getByRole('link', { name: l.label, exact: true })).toBeVisible();
  await expect(pack.getByRole('button', { name: 'Pets', exact: true })).toBeVisible();
  await expect(pack.getByRole('button', { name: 'Places', exact: true })).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  await pack.getByRole('button', { name: 'Pantry', exact: true }).click();
  await expect(pack.getByRole('heading', { name: 'Stash' })).toBeVisible();

  await pack.getByRole('link', { name: 'Journal', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  expect(navigations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(canvasOf(page)).toBeVisible();
  await expect(pack).toHaveCount(0);

  await openBackpack(page);
  await pack.getByRole('link', { name: 'Kitchen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kitchen' })).toBeVisible();
  expect(navigations).toEqual([]);
});

test('a code link is never blocked by the creator', async ({ browser }) => {
  const time = baseSave.savedAt + 30 * 60_000;
  const sharer = await deviceAt(browser, time);
  await onboard(sharer, 'Share barn');
  await sharer.getByRole('button', { name: 'Share' }).click();
  await sharer.getByRole('button', { name: /Send a copy/ }).click();
  const link = (await sharer.getByTestId('share-link').textContent())!.trim();

  // A keeperless restored coop opens the adopt link: the Adopt screen, with no creator in front of it.
  const page = await deviceAt(browser, time);
  await restored(page, keeperless());
  await page.goto(link);
  await expect(page.getByText('From Share barn')).toBeVisible();
  await expect(creator(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Adopt', exact: true }).click();
  await expect(page).not.toHaveURL(link);
  await page.goto('/#/');
  await expect(creator(page)).toBeVisible();

  // A first launch on the link: after the greeting it opens the link, with no keeper step.
  const fresh = await deviceAt(browser, time);
  await fresh.goto(link);
  await nameCoopAndHatch(fresh, 'New barn');
  await fresh.getByRole('button', { name: 'Continue' }).click();
  await expect(fresh).toHaveURL(link);
  await expect(fresh.getByText('From Share barn')).toBeVisible();
  await expect(creator(fresh)).toHaveCount(0);
});
