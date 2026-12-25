import { expect, test } from '@playwright/test';
import { freshPage, onboard, openPets, petHeader } from './helpers';

test('care for the first pet, back up and restore on another device', async ({ browser }, testInfo) => {
  // 1. First launch → name the coop → the egg hatches.
  const page = await freshPage(browser);
  await onboard(page, 'Moon barn');
  const { name } = await petHeader(page);

  // 2. A few hours later, Feed → Chow fills the hunger bar.
  await page.clock.fastForward('04:00:00');
  const hunger = page.getByRole('meter', { name: 'Hunger' }).locator('.on');
  await expect.poll(() => hunger.count()).toBeLessThan(8);
  const before = await hunger.count();
  await page.getByRole('button', { name: 'Feed' }).click();
  await page.getByRole('button', { name: /^Chow/ }).click();
  await expect.poll(() => hunger.count()).toBeGreaterThan(before);

  // 3. Back up, then restore that file on a fresh device.
  await page.goto('/#/settings');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up', exact: true }).click();
  const file = testInfo.outputPath('backup.json');
  await (await downloading).saveAs(file);

  const other = await freshPage(browser);
  await onboard(other, 'Other barn');
  await other.goto('/#/settings');
  await other.locator('input[type=file]').setInputFiles(file);
  await other.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(other.getByText('Backup restored.')).toBeVisible();
  await other.goto('/#/');
  await expect(other.getByRole('heading', { name: 'Moon barn' })).toBeVisible();
  await openPets(other);
  await expect(other.locator('.pet-chip', { hasText: name })).toBeVisible();
});
