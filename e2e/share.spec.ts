import { expect, test } from '@playwright/test';
import { freshPage, nameCoopAndHatch, onboard, openPets, petHeader, petIdFromUrl } from './helpers';

test('share a copy and an egg between two devices', async ({ browser, baseURL }) => {
  // 1. A creates a coop and its starter pet hatches.
  const a = await freshPage(browser);
  const aPetId = await onboard(a, 'Sunny barn');
  const aPet = await petHeader(a);

  // 2. A shares a copy and reads the link.
  await a.getByRole('button', { name: 'Share' }).click();
  await a.getByRole('button', { name: /Send a copy/ }).click();
  const copyLink = (await a.getByTestId('share-link').textContent())!.trim();
  expect(copyLink.startsWith(`${new URL(baseURL!).origin}/#/adopt/`)).toBe(true);
  expect(copyLink).toMatch(/#\/adopt\/[A-Za-z0-9_-]{20,}$/);
  await expect(a.getByRole('img', { name: /QR code/ })).toBeVisible();

  // 3. B opens the link, goes through onboarding (no keeper step on a code link) and adopts.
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
  // Chips follow arrival order: B's starter, A's copy, then the hatchling.
  await openPets(b);
  const chips = b.locator('.pet-chip');
  await expect(chips).toHaveCount(3);
  await chips.last().click();
  await b.getByRole('button', { name: 'More', exact: true }).click();
  await expect(b).toHaveURL(/#\/pet\//);
  expect(petIdFromUrl(b)).not.toBe(aPetId);
  await expect(b.getByText('From Sunny barn')).toBeVisible();

  // 5. The same egg link can't be adopted twice.
  await b.goto(eggLink);
  await b.getByRole('button', { name: 'Adopt' }).click();
  await expect(b.getByText("You've already adopted this egg.")).toBeVisible();
});
