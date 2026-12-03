import { expect, test } from '@playwright/test';
import { freshPage, nameCoopAndHatch, onboard, petHeader, petIdFromUrl } from './helpers';

test('share a copy and an egg between two devices', async ({ browser }) => {
  // 1. A creates a coop and its starter pet hatches.
  const a = await freshPage(browser);
  const aPetId = await onboard(a, 'Sunny barn');
  const aPet = await petHeader(a);

  // 2. A shares a copy and reads the link.
  await a.getByRole('button', { name: 'Share' }).click();
  await a.getByRole('button', { name: /Send a copy/ }).click();
  const copyLink = (await a.getByTestId('share-link').textContent())!.trim();
  expect(copyLink).toMatch(/^http:\/\/localhost:4173\/#\/adopt\/[A-Za-z0-9_-]{20,}$/);
  await expect(a.getByRole('img', { name: /QR code/ })).toBeVisible();

  // 3. B opens the link, goes through onboarding and adopts.
  const b = await freshPage(browser);
  await b.goto(copyLink);
  await nameCoopAndHatch(b, 'Moon barn');
  await b.getByRole('button', { name: 'Continue' }).click();
  await expect(b).toHaveURL(copyLink);
  await expect(b.getByText('From Sunny barn')).toBeVisible();
  await b.getByRole('button', { name: 'Adopt' }).click();
  await expect(b).toHaveURL(new RegExp(`#/pet/${aPetId}$`));
  expect(await petHeader(b)).toEqual(aPet);

  // 4. A shares an egg; B adopts it, it incubates and hatches "From Sunny barn".
  await a.goto(`/#/pet/${aPetId}`);
  await a.getByRole('button', { name: 'Share' }).click();
  await a.getByRole('button', { name: /Send an egg/ }).click();
  const eggLink = (await a.getByTestId('share-link').textContent())!.trim();
  expect(eggLink).not.toBe(copyLink);
  await b.goto(eggLink);
  await expect(b.getByText('Egg', { exact: true })).toBeVisible();
  await b.getByRole('button', { name: 'Adopt' }).click();
  await expect(b).toHaveURL(/#\/$/);
  await expect(b.getByText(/^Egg hatches in/)).toBeVisible();
  await b.clock.fastForward('11:00');
  await expect(b.getByText(/^Egg hatches in/)).toHaveCount(0);
  const chips = b.locator('.pet-chip');
  await expect(chips).toHaveCount(3);
  // The hatchling is the pet that isn't A's copy but still says it came from A's coop.
  let found = false;
  for (let i = 0; i < 3 && !found; i++) {
    await b.goto('/#/');
    await b.locator('.pet-chip').nth(i).click();
    await expect(b).toHaveURL(/#\/pet\//);
    if (petIdFromUrl(b) === aPetId) continue;
    await expect(b.locator('.trait-card')).toBeVisible();
    found = await b.getByText('From Sunny barn').isVisible();
  }
  expect(found).toBe(true);

  // 5. The same egg link can't be adopted twice.
  await b.goto(eggLink);
  await b.getByRole('button', { name: 'Adopt' }).click();
  await expect(b.getByText("You've already adopted this egg.")).toBeVisible();
});
