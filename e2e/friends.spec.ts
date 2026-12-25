import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { freshPage, onboard, openBackpack, petHeader, petIdFromUrl } from './helpers';

/** The stash count for a food on the Kitchen screen ("Glowberry 2"). */
async function kitchenCount(page: Page, food: string): Promise<number> {
  await page.goto('/#/kitchen');
  const text = await page.getByText(new RegExp(`^${food} \\d+$`)).first().textContent();
  return Number(/(\d+)$/.exec(text!)![1]);
}

test('gifts and team trips between two coops, with the network off', async ({ browser }) => {
  // 1. Two coops, each with a starter pet. Both are installed and cached, then the network goes away.
  const a = await freshPage(browser);
  const aPetId = await onboard(a, 'Sunny barn');
  const aPet = await petHeader(a);
  const b = await freshPage(browser);
  await onboard(b, 'Moon barn');
  const bPet = await petHeader(b);
  for (const p of [a, b]) {
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => p.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
    await p.context().setOffline(true);
  }
  const failed: string[] = [];
  for (const p of [a, b]) p.on('requestfailed', (r) => failed.push(r.url()));

  // 2. A gives 2 Glowberries away: the Kitchen count drops by 2, and "Gifts you made" survives a reload.
  const before = await kitchenCount(a, 'Glowberry');
  expect(before).toBeGreaterThanOrEqual(2);
  await a.goto('/#/');
  await openBackpack(a);
  await a.getByRole('link', { name: 'Send a gift' }).click();
  await expect(a.getByRole('heading', { name: 'Send a gift' })).toBeVisible();
  await a.getByLabel('Glowberry', { exact: true }).check();
  await a.getByRole('button', { name: 'More Glowberry' }).click();
  await expect(a.locator('output[aria-label="Glowberry to give"]')).toHaveText('2');
  await a.getByRole('button', { name: 'Make gift code' }).click();
  const giftLink = (await a.getByTestId('gift-link').textContent())!.trim();
  expect(giftLink).toMatch(/#\/gift\/[A-Za-z0-9_-]{20,}$/);
  expect(await kitchenCount(a, 'Glowberry')).toBe(before - 2);
  await a.reload();
  await a.goto('/#/gift');
  const made = a.getByRole('region', { name: 'Gifts you made' });
  await expect(made.getByText('2 Glowberries')).toBeVisible();

  // 3. B takes it once; the same link again says it is already taken.
  await b.goto(giftLink);
  await expect(b.getByText('Sunny barn sent you 2 Glowberries')).toBeVisible();
  await b.getByRole('button', { name: 'Take it' }).click();
  await expect(b.getByText('Added to your coop!')).toBeVisible();
  await b.goto('/#/');
  await b.goto(giftLink);
  await b.getByRole('button', { name: 'Take it' }).click();
  await expect(b.getByText("You've already taken this gift.")).toBeVisible();

  // 4. A sends a team trip code. B picks its pet and a place and the trip is under way.
  await a.goto(`/#/pet/${aPetId}`);
  await a.getByRole('button', { name: 'Share' }).click();
  await a.getByRole('button', { name: /Send a team trip code/ }).click();
  const teamLink = (await a.getByTestId('share-link').textContent())!.trim();
  expect(teamLink).toMatch(/#\/team\/[A-Za-z0-9_-]{20,}$/);
  await b.goto(teamLink);
  await b.getByRole('button', { name: new RegExp(`^${bPet.name}`) }).click();
  await b.getByRole('button', { name: 'Go to Mossy Woods' }).click();
  await expect(b).toHaveURL(/#\/pet\//);
  const bPetId = petIdFromUrl(b);
  await expect(b.getByText('is exploring Mossy Woods')).toBeVisible();

  // 5. The trip ends: the report names the friend and offers a thank-you, which opens the gift screen.
  await b.clock.fastForward('16:00');
  await expect(b.getByRole('heading', { name: `${bPet.name} is back!` })).toBeVisible();
  await expect(b.getByText(`with ${aPet.name} from Sunny barn`)).toBeVisible();
  await b.getByRole('button', { name: `Send ${aPet.name} a thank-you` }).click();
  await expect(b.getByRole('heading', { name: `A thank-you for ${aPet.name}` })).toBeVisible();

  // 6. The diary has the team trip line.
  await b.goto(`/#/pet/${bPetId}`);
  await b.getByRole('button', { name: 'Nice!' }).click();
  await expect(b.getByRole('region', { name: 'Diary' }).getByText(new RegExp(`team trip to the .* with ${aPet.name}`))).toBeVisible();

  // 7. The same team link can't be used twice.
  await b.goto(teamLink);
  await b.getByRole('button', { name: new RegExp(`^${bPet.name}`) }).click();
  await b.getByRole('button', { name: 'Go to Mossy Woods' }).click();
  await expect(b.getByText("You've already been on a trip with this code.")).toBeVisible();

  expect(failed).toEqual([]);
});
