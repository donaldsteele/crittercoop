import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { festivalNow } from '../src/core/festival';
import type { CoopState } from '../src/core/types';
import { sideScroll } from './comfort-checks';
import { onboard, openPets } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });

type Save = { revision: number; savedAt: number; coop: CoopState };
const baseSave = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8')) as Save;
const START = baseSave.savedAt + 60_000;

/** save.m21.json with the sitter off: its pet sitter would freeze the pets. */
function areasSave(): Save {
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

/** The Yard bar's Places, then one entry of the current area's list (a place, Decorate or a "Go to …"). */
async function places(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
  await panelOf(page, 'Places').getByRole('button', { name, exact: true }).click();
}

/** Taps the middle of a tile in the current area: one CSS pixel per world pixel, offset by the camera the canvas reports. */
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

test('out of the yard: the Meadow, its pet, bush and stall; the Orchard; decor back in the Yard', async ({ browser }) => {
  const page = await deviceAt(browser, START);
  await restored(page, areasSave());
  const canvas = canvasOf(page);
  // Big text is on in the fixture: every new panel below is checked for sideways scroll with it.
  expect(baseSave.coop.settings.comfort?.big).toBe(true);
  await expect(canvas).toHaveAttribute('data-area', 'yard');

  // Through the yard gate: Places → Go to the Meadow.
  await places(page, 'Go to the Meadow');
  await expect(canvas).toHaveAttribute('data-area', 'meadow');

  // Meadow bush 5 (forage slot 5, the bush at tile 4,6) was searched a minute before the fixture's savedAt: it is bare.
  // Places → Bushes would open the first bush with food (bush 6), so it is tapped on the canvas, now, while the keeper
  // stands on the gate arrival tile and the camera shows the Meadow's left edge.
  await tapTile(page, 4, 6);
  const bush = panelOf(page, 'Bush');
  await expect(bush).toBeVisible();
  // It regrows 90 min after its search; onboarding's 11-minute hatch and the restore have run the clock on since then.
  await expect(bush.getByText(/^Nothing left\. It grows back in /)).toBeVisible();
  await expect(bush.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-area', 'meadow');
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  // Hush rests in the Meadow: the Pets list's "Resting in the Meadow" chip opens its panel.
  await openPets(page);
  await page.getByRole('group', { name: 'Resting in the Meadow' }).getByRole('button', { name: 'Hush', exact: true }).click();
  const hush = panelOf(page, 'Hush');
  await expect(hush).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await hush.getByRole('button', { name: 'Pat', exact: true }).click();
  await expect(statusOf(hush)).toHaveText('Hush leans into the pat.');
  await expect(hush.getByRole('button', { name: 'Pat · done today' })).toBeDisabled();
  await hush.getByRole('button', { name: 'Toss a ball', exact: true }).click();
  await expect(statusOf(hush)).toHaveText('Hush chases the ball.');
  await expect(hush.getByRole('button', { name: 'Toss a ball · done today' })).toBeDisabled();
  // Two pets are home (one on a trip): there is room, so Bring to Coop is on, and the panel closes once she is home.
  await hush.getByRole('button', { name: 'Bring to Coop', exact: true }).click();
  await expect(hush).toBeHidden();
  const hushId = Object.keys(baseSave.coop.pets).find((id) => baseSave.coop.pets[id]!.pet.name === 'Hush')!;
  await expect.poll(async () => (await storedSave(page)).coop.pets[hushId]!.life.place).toBe('coop');

  // The stall shows this week's festival.
  await places(page, 'Festival stall');
  const fest = festivalNow(baseSave.coop, START).def.name;
  const stall = panelOf(page, fest);
  await expect(stall).toBeVisible();
  await expect(stall.getByText("This week's festival", { exact: false })).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  // The Old Orchard: Fruit trees opens the first tree with fruit. Tree 0 was shaken ten minutes before savedAt, so it
  // opens tree 1 (the second tree); Shake gives 2 items and records tree 1 only.
  await places(page, 'Go to the Orchard');
  await expect(canvas).toHaveAttribute('data-area', 'orchard');
  await places(page, 'Fruit trees');
  const tree = panelOf(page, 'Fruit tree');
  await expect(tree.getByText('Ripe fruit hangs from the branches.')).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  const before = await stashed(page);
  await tree.getByRole('button', { name: 'Shake', exact: true }).click();
  await expect(statusOf(tree)).toContainText('You gathered');
  await expect.poll(() => stashed(page)).toBe(before + 2);
  const orchard = (await storedSave(page)).coop.orchard!;
  expect(Object.keys(orchard).sort()).toEqual(['0', '1']);
  expect(orchard[0]).toBe(baseSave.coop.orchard![0]);
  expect(orchard[1]).toBeGreaterThanOrEqual(START);
  await expect(tree.getByText(/^Nothing left\. It grows back in /)).toBeVisible();

  // Back to the Yard and Decorate: Yard 3 (slot 4) is empty; place a Little Fence (one is free), and the save holds it.
  await places(page, 'Go to the Yard');
  await expect(canvas).toHaveAttribute('data-area', 'yard');
  await places(page, 'Decorate');
  const list = panelOf(page, 'Decorate');
  await expect(list).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  expect(baseSave.coop.yard?.[4]).toBeUndefined();
  await list.getByRole('button', { name: 'Yard 3: empty', exact: true }).click();
  const spot = panelOf(page, 'Yard 3: empty');
  await expect(spot).toBeVisible();
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await spot.getByRole('group', { name: 'Pick a piece for Yard 3' }).getByRole('button', { name: 'Little Fence (1 left)', exact: true }).click();
  await expect(panelOf(page, 'Yard 3: Little Fence')).toBeVisible();
  await expect.poll(async () => (await storedSave(page)).coop.yard?.[4]).toBe(2); // Little Fence is DECOR id 2
  await expect(canvas).toHaveAttribute('data-area', 'yard');
});

test('old routes open their places in the world, and the address becomes #/', async ({ browser }) => {
  const page = await deviceAt(browser, START);
  await restored(page, areasSave());
  const canvas = canvasOf(page);
  const fest = festivalNow(baseSave.coop, START).def.name;

  await page.goto('/#/meadow');
  await expect(canvas).toHaveAttribute('data-area', 'meadow');
  await expect(canvas).toHaveAttribute('aria-label', /^The meadow\./);
  await expect(page).toHaveURL(/#\/$/);

  await page.goto('/#/kitchen');
  await expect(canvas).toHaveAttribute('data-area', 'yard');
  await expect(panelOf(page, 'Cooking pot')).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);

  await page.goto('/#/decorate');
  await expect(canvas).toHaveAttribute('data-area', 'yard');
  await expect(panelOf(page, 'Decorate')).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);

  await page.goto('/#/festival');
  await expect(canvas).toHaveAttribute('data-area', 'meadow');
  await expect(panelOf(page, fest)).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
});
