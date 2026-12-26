import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { sideScroll } from './comfort-checks';
import { onboard, openBackpack, petIdFromUrl, storedCoop } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });

type Save = { savedAt: number; coop: Record<string, unknown> };
const baseSave = JSON.parse(readFileSync('tests/fixtures/save.m18.json', 'utf8')) as Save;
/** Goes offline once the app is cached, as dressup.spec does: everything after this runs with no network. */
async function goOffline(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);
}

const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

test('placing pieces in the yard, by touch and by keyboard, and the diary notes it once', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install({ time: Date.UTC(2026, 5, 10, 12) });
  const petId = await onboard(page, 'Cosy barn');
  await goOffline(page);
  await page.goto('/#/');
  await openBackpack(page);
  await expect(page.locator('.backpack').getByRole('link', { name: 'Decorate', exact: true })).toBeVisible();
  await expect(page.locator('header').getByText('Decorate')).toHaveCount(0);
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);

  // #/decorate opens the world's list of decor spots (v0.21.0); the address then settles on #/.
  await page.goto('/#/decorate');
  await expect(page).toHaveURL(/#\/$/);
  expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Yard 1: empty' }).click();
  await page.getByRole('button', { name: 'Flower Pot (1 left)' }).click();
  await expect(page.getByRole('heading', { name: 'Yard 1: Flower Pot' })).toBeVisible();
  // The screen updates before the write lands: wait until the stored save has the Flower Pot (id 1), then reload.
  await expect.poll(async () => Object.values((await storedCoop(page))?.yard ?? {})).toEqual([1]);

  await page.reload();
  await page.goto('/#/decorate');
  await expect(page.getByRole('button', { name: 'Yard 1: Flower Pot' })).toBeVisible();

  await page.goto(`/#/pet/${petId}/diary`);
  await expect(page.getByText('We made the coop extra cosy!')).toHaveCount(1);

  // Keyboard only. A panel moves focus to its heading once it has painted: wait for that, as a keyboard player lands
  // there, before moving focus on (else the panel's own focus can land between the focus and the key).
  await page.goto('/#/decorate');
  await expect(page.getByRole('heading', { name: 'Decorate', exact: true })).toBeFocused();
  const yard2 = page.getByRole('button', { name: 'Yard 2: empty' });
  await yard2.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Yard 2: empty' })).toBeFocused();
  const fence = page.getByRole('button', { name: 'Little Fence (1 left)' });
  await fence.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Yard 2: Little Fence' })).toBeVisible();
});

async function deviceAt(browser: Parameters<Parameters<typeof test>[2]>[0]['browser'], time: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install({ time });
  return page;
}

test('a decor gift: made from the spare pieces, taken, and placed by the friend', async ({ browser }) => {
  const save = JSON.parse(JSON.stringify(baseSave)) as Save;
  delete save.coop.sitter;

  const a = await deviceAt(browser, baseSave.savedAt + 60_000);
  await onboard(a, 'Temp barn');
  await goOffline(a);
  await a.goto('/#/settings');
  await a.locator('input[type=file]').setInputFiles(asBackup(save));
  await a.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(a.getByText('Backup restored.')).toBeVisible();

  await a.goto('/#/gift');
  const rows = a.getByRole('region', { name: 'What to give' });
  await expect(rows.getByText('Mushroom Stool', { exact: true })).toBeVisible();
  await expect(rows.getByText('Flower Pot')).toHaveCount(0);
  await expect(rows.getByText('Kite')).toHaveCount(0);
  await rows.getByLabel('Mushroom Stool', { exact: true }).check();
  await expect(a.locator('output[aria-label="Mushroom Stool to give"]')).toHaveText('1');
  await a.getByRole('button', { name: 'Make gift code' }).click();
  const giftLink = (await a.getByTestId('gift-link').textContent())!.trim();
  expect(giftLink).toMatch(/#\/gift\/[A-Za-z0-9_-]{20,}$/);

  const b = await deviceAt(browser, baseSave.savedAt + 60_000);
  await onboard(b, 'Friend barn');
  await goOffline(b);
  await b.goto(giftLink);
  await expect(b.getByText(/sent you a Mushroom Stool/)).toBeVisible();
  await b.getByRole('button', { name: 'Take it' }).click();
  await expect(b.getByText('Added to your coop!')).toBeVisible();
  await b.getByRole('link', { name: 'Decorate the coop' }).click();
  await b.getByRole('button', { name: /^Yard 1:/ }).click();
  await expect(b.getByRole('button', { name: 'Mushroom Stool (1 left)' })).toBeVisible();
});
