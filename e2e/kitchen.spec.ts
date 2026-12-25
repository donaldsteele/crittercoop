import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { onboard, openBackpack, openPet, openPlace } from './helpers';

const FIXTURE = 'tests/fixtures/save.m5.json';
const save = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { savedAt: number; coop: { pets: Record<string, { pet: { name: string }; life: { needs: { energy: number } } }> } };
// The fixture is frozen, so tire Hoot in this copy: a treat is only eaten by a pet that is tired.
for (const e of Object.values(save.coop.pets)) if (e.pet.name === 'Hoot') e.life.needs.energy = 5;
/** The fixture is a raw save; a backup file carries the app marker too, as Back up writes it. */
const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save })) };

test('gather, cook and feed a treat to a tired pet offline', async ({ browser }) => {
  // 1. A fresh device whose clock reads 30 minutes after the fixture was saved, then the M5 save restored:
  //    Oak barn, with 2 of every ingredient in the stash and Hoot (adult, tired: Energy about 5) in the Coop.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: save.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  // 2. Cached, then the network goes away.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oak barn' })).toBeVisible();

  // 3. The Kitchen from the backpack: the cooking pot's panel (v0.21.0), with the stash and no treats yet. The three
  //    gathering games are at their spots: the garden bed's, the pond's and the bush's Play buttons.
  await openBackpack(page);
  await page.getByRole('link', { name: 'Kitchen' }).or(page.getByRole('button', { name: 'Kitchen' })).first().click();
  const pot = page.getByRole('region', { name: 'Cooking pot' });
  await expect(pot).toBeVisible();
  await expect(pot.getByRole('heading', { name: 'Stash' })).toBeVisible();
  await expect(pot.getByText('No treats yet. Cook one from the Cookbook.')).toBeVisible();
  for (const [place, g] of [['Garden', 'Berry Patch'], ['Bushes', 'Forage'], ['Pond', 'Pond']] as const) {
    await openPlace(page, place);
    await expect(page.getByRole('button', { name: `Play ${g}`, exact: true })).toBeVisible();
  }

  // 4. Pond with the keyboard. Only runFor moves time from here, so the round can't end between a check and a key.
  await page.getByRole('button', { name: 'Play Pond', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await expect(page.getByText(/^Score: \d+$/)).toBeVisible();
  const zone = page.getByTestId('pond-zone');
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(500);
    if (await zone.isVisible()) await page.keyboard.press('Space');
  }
  await page.clock.runFor('00:30');
  await expect(page.getByRole('heading', { name: 'Pond over!' })).toBeVisible();
  await expect(page.getByText(/^You gathered /)).toBeVisible();
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  // Back to the yard, the pond's panel still open; then to the pot.
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('region', { name: 'Pond' })).toBeVisible();
  await openPlace(page, 'Cooking pot');

  // 5. Cook Berry Tart (2 Glowberry, 1 Honeycomb are in the stash) and play Stir out.
  await page.getByRole('button', { name: 'Cook Berry Tart' }).click();
  await expect(page).toHaveURL(/#\/kitchen\/cook\/1$/);
  await page.clock.runFor(100); // the clock is paused, and the effect that focuses Start waits on a frame
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await page.clock.runFor('00:30'); // the Stir round is 24 s
  await expect(page.getByText(/^Berry Tart ×[12] is ready!$/)).toBeVisible();
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(/^Berry Tart ×[12]$/)).toBeVisible();

  // 6. Hoot is tired: the pet page says so and links to the Kitchen; Feed offers the treat with its Energy, and eating it raises the Energy bar.
  await page.clock.resume();
  await page.goto('/#/');
  await openPet(page, 'Hoot');
  await expect(page.getByText('Hoot is too tired. Cook a treat in the Kitchen?').first()).toBeVisible();
  await page.getByRole('link', { name: 'Open the Kitchen' }).click();
  // The Kitchen is the cooking pot's panel now (v0.21.0); the address settles on #/.
  await expect(page.getByRole('region', { name: 'Cooking pot' })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await page.goto('/#/');
  await openPet(page, 'Hoot');
  const energy = page.getByRole('meter', { name: 'Energy' }).locator('.on');
  const before = await energy.count();
  await page.getByRole('button', { name: 'Feed' }).click();
  await expect(page.getByRole('heading', { name: 'Treats' })).toBeVisible();
  await page.getByRole('button', { name: /^Berry Tart ×[12] · \+\d+ Energy$/ }).click();
  await expect.poll(() => energy.count()).toBeGreaterThan(before);
  expect(failed).toEqual([]);
});
