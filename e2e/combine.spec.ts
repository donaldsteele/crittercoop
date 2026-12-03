import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

const FIXTURE = 'tests/fixtures/save.m5.json';
const save = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { savedAt: number };
const { savedAt } = save;
/** The fixture is a raw save; a backup file carries the app marker too, as Back up writes it. */
const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save })) };

test('two adults find a secret recipe offline', async ({ browser }) => {
  // 1. A fresh device whose clock reads 30 minutes after the fixture was saved.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');

  // 2. Restore the M5 save: Sorrel (fox), Cinder (phoenix) and Hoot (owl) in the Coop, recipe 2 found.
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  // 3. Once the service worker has cached the app, go offline and reload.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oak barn' })).toBeVisible();

  // 4. Hoot combined 1 h before savedAt. Onboarding fast-forwarded 11 minutes on top of the 30, so 1 h 41 m have
  //    passed and 22 h 19 m are left, which rounds up to 23 hours. Restoring also hatched the save's incubating egg,
  //    so the Coop holds the three adults and a Baby.
  await page.locator('.pet-chip', { hasText: 'Hoot' }).click();
  await expect(page.getByRole('button', { name: 'Combine' })).toBeDisabled();
  await expect(page.getByText('Hoot needs a rest. Ready again in about 23 hours.')).toBeVisible();

  // 5. Sorrel's partner list: Cinder is ready, Hoot is resting.
  await page.goto('/#/');
  await page.locator('.pet-chip', { hasText: 'Sorrel' }).click();
  await page.getByRole('button', { name: 'Combine' }).click();
  await expect(page.getByText('Secret recipes found: 1 of 8')).toBeVisible();
  const partners = page.getByRole('list', { name: 'Partners' });
  await expect(partners.getByRole('button', { name: /^Cinder/ })).toContainText('Ready');
  await expect(partners.getByRole('button', { name: /^Hoot/ })).toContainText('Hoot needs a rest. Ready again in about 23 hours.');

  // 6. Fox and phoenix: the Emberfox recipe.
  await partners.getByRole('button', { name: /^Cinder/ }).click();
  await page.getByRole('button', { name: 'Combine', exact: true }).click();
  await expect(page.getByText('Secret recipe found! Something new is inside.')).toBeVisible();
  await expect(page.getByText('Secret recipes found: 2 of 8')).toBeVisible();

  // 7. The egg hatches 10 minutes later.
  await page.goto('/#/');
  await page.clock.fastForward('11:00');
  await expect(page.getByRole('status').filter({ hasText: /hatched! It's a brand-new Emberfox\./ })).toBeVisible();

  // 8. Nothing was fetched from the network.
  expect(failed).toEqual([]);
});
