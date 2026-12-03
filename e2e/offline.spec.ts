import { expect, test } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

test('the app works with the network off after the first load', async ({ browser }) => {
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Offline barn');
  const { name } = await petHeader(page);

  // The service worker installs (precaching every file) and activates.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);

  await context.setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Offline barn' })).toBeVisible();

  // A core action still works: open the pet and feed it.
  await page.locator('.pet-chip', { hasText: name }).click();
  await page.clock.fastForward('04:00:00');
  const hunger = page.getByRole('meter', { name: 'Hunger' }).locator('.on');
  await expect.poll(() => hunger.count()).toBeLessThan(8);
  const before = await hunger.count();
  await page.getByRole('button', { name: 'Feed' }).click();
  await page.getByRole('button', { name: /^Chow/ }).click();
  await expect.poll(() => hunger.count()).toBeGreaterThan(before);

  // The QR share screen renders offline.
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: /Send a copy/ }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByTestId('share-link')).toContainText('/#/adopt/');

  // Settings confirms the app is set up for offline play.
  await page.goto('/#/settings');
  await expect(page.getByText('Ready for offline play')).toBeVisible();

  // The pixel font and sprites came from the cache.
  expect(await page.evaluate(() => document.fonts.check('16px "Pixelify Sans"'))).toBe(true);
  expect(failed).toEqual([]);
});

test('the first load fetches no missing file, the favicon included', async ({ page }) => {
  const missing: string[] = [];
  const errors: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) missing.push(`${r.status()} ${r.url()}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await expect(page.getByLabel('Name your coop')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/icons/icon-192.png');
});
