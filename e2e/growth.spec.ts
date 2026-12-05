import { expect, test } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

test('a pet grows up to an Adult offline', async ({ browser }) => {
  // 1. First launch: the starter egg hatches into a Baby.
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Grow barn');
  const { name } = await petHeader(page);

  // 2. Once the service worker has precached the app, go offline and reload.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.reload();

  // 3. A fresh Baby: about 3 days to go.
  await expect(page.locator('.pet-card .sub')).toContainText('Baby');
  await expect(page.getByText('Grows up in about 3 days.')).toBeVisible();
  await page.clock.runFor(500);
  await expect(page.locator('.pet-card canvas')).toHaveAttribute('data-art', 'baby');

  // 4. Halfway there, feed it, which also resets the runaway clock (72 h without care, the same moment it grows).
  await page.clock.fastForward('36:00:00');
  await page.getByRole('button', { name: 'Feed' }).click();
  await page.getByRole('button', { name: /^Chow/ }).click();

  // 5. The hint counts down.
  await expect(page.getByText('Grows up in about 2 days.')).toBeVisible();

  // 6. In the Coop, the rest of the time passes and it grows up.
  await page.goto('/#/');
  await page.clock.fastForward('36:30:00');
  await expect(page.getByRole('status').filter({ hasText: 'grew up!' })).toContainText(`${name} grew up!`);

  // 7. Its page says Adult, with no hint.
  await page.locator('.pet-chip', { hasText: name }).click();
  await expect(page.locator('.pet-card .sub')).toContainText('Adult');
  await expect(page.getByText(/Grows up in about/)).toHaveCount(0);
  // The canvas paints the 24 px adult sheet; a sheet that failed to load would paint the baby art instead.
  await page.clock.runFor(500); // a fake clock paints only when animation frames run
  await expect(page.locator('.pet-card canvas')).toHaveAttribute('data-art', 'adult');

  // 8. Nothing reached for the network.
  expect(failed).toEqual([]);
});
