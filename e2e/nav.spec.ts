import { expect, test } from '@playwright/test';
import { freshPage, onboard } from './helpers';

// The bottom nav switches screens in place: a navigation per tab tap could freeze the screen on some Android phones.
test('the Yard and Backpack links switch screens without navigating, and Back returns to the screen the address names', async ({ browser }) => {
  const page = await freshPage(browser);
  const petId = await onboard(page, 'Nav Coop');
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));
  const backpack = page.getByRole('heading', { name: 'Backpack', level: 3 });
  const yardBar = page.getByRole('navigation', { name: 'Yard' });

  // From the pet page: Backpack, then the yard (the backpack's Close), then Backpack again from the Yard bar.
  await page.locator('.navbar').getByRole('link', { name: 'Backpack' }).click();
  await expect(backpack).toBeVisible();
  await page.getByRole('region', { name: 'Backpack' }).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(backpack).toHaveCount(0);
  await expect(page.getByRole('img', { name: /^The yard/ })).toBeVisible();
  await yardBar.getByRole('button', { name: 'Backpack', exact: true }).click();
  await expect(backpack).toBeVisible();
  expect(page.url()).toMatch(new RegExp(`#/pet/${petId}$`));
  expect(navigations).toEqual([]);

  // Back (Escape is Chrome's desktop stand-in for Android Back) closes the tab and shows the pet again.
  await page.keyboard.press('Escape');
  await expect(page.locator('.pet-card')).toBeVisible();
  await expect(page.locator('.navbar a[aria-current="page"]')).toHaveText('Backpack');
});
