import { expect, test } from '@playwright/test';
import { freshPage, onboard, openPet, openPets, petHeader } from './helpers';

test('an expedition works offline', async ({ browser }) => {
  // 1. A coop with a hatched pet.
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Trail barn');
  const { name } = await petHeader(page);

  // 2. Installed and cached, then the network goes away.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await context.setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Trail barn' })).toBeVisible();

  // 3. From the pet page to the Quest screen.
  await openPet(page, name);
  await page.getByRole('button', { name: 'Quest' }).click();
  await expect(page.getByRole('heading', { name: `Where should ${name} go?` })).toBeVisible();

  // 4. Off to Mossy Woods: back on the pet page, which shows the trip and locks care.
  await page.getByRole('button', { name: 'Go to Mossy Woods' }).click();
  await expect(page).toHaveURL(/#\/pet\//);
  await expect(page.getByText('is exploring Mossy Woods')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Feed' })).toBeDisabled();
  await expect(page.getByText(`${name} is away exploring`)).toBeVisible();

  // 5. The trip (15 minutes at most) ends and the report shows.
  await page.clock.fastForward('16:00');
  await expect(page.getByRole('heading', { name: `${name} is back!` })).toBeVisible();
  await expect(page.locator('.report-card').getByText('Mossy Woods', { exact: true })).toBeVisible();

  // 6. Nice! puts the report away; the pet can be cared for again.
  await page.getByRole('button', { name: 'Nice!' }).click();
  await expect(page.getByRole('heading', { name: `${name} is back!` })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Feed' })).toBeEnabled();

  // 7. Nothing went to the network.
  expect(failed).toEqual([]);
});

test('a runaway leaves a note and a search brings it home', async ({ browser }) => {
  const page = await freshPage(browser);
  await onboard(page, 'Note barn');
  const { name } = await petHeader(page);

  // Installed and cached, then the network goes away: the whole story runs offline.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));

  // 72 hours without care: the pet runs away and leaves a note.
  await page.clock.fastForward((72 * 60 + 1) * 60_000);
  await page.goto('/#/');
  await openPets(page);
  const chip = page.getByRole('link', { name: `${name}'s note` });
  await expect(chip).toBeVisible();
  await chip.click();
  // The pet's voice may change the case, so compare lowercased.
  expect((await page.locator('.note-paper').textContent())!.toLowerCase()).toContain(name.toLowerCase());

  // Go looking; the search takes an hour.
  await page.getByRole('button', { name: /^Go looking in / }).click();
  await openPets(page);
  await expect(page.locator('.pet-chip', { hasText: `${name} · back in` })).toBeVisible();
  await page.clock.fastForward(61 * 60_000);
  await openPet(page, name);
  await expect(page.getByRole('heading', { name: `You found ${name}!` })).toBeVisible();
  await page.getByRole('button', { name: 'Nice!' }).click();
  await expect(page.getByRole('button', { name: 'Feed' })).toBeEnabled();
  expect(failed).toEqual([]);
});
