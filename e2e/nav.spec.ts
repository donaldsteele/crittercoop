import { expect, test } from '@playwright/test';
import { freshPage, onboard } from './helpers';

// The bottom nav switches screens in place: a navigation per tab tap could freeze the screen on some Android phones.
test('bottom-nav tabs switch screens without navigating, and Back returns to the screen the address names', async ({ browser }) => {
  const page = await freshPage(browser);
  const petId = await onboard(page, 'Nav Coop');
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));
  const nav = page.locator('.navbar');
  const current = nav.locator('a[aria-current="page"]');

  for (const [tab, heading] of [['Meadow', 'Meadow'], ['Adopt', 'Adopt'], ['Settings', 'Settings'], ['Meadow', 'Meadow'], ['Adopt', 'Adopt']] as const) {
    await nav.getByRole('link', { name: tab }).click();
    await expect(current).toHaveText(tab);
    await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
  }
  expect(page.url()).toMatch(new RegExp(`#/pet/${petId}$`));
  expect(navigations).toEqual([]);

  // Back (Escape is Chrome's desktop stand-in for Android Back) closes the tab and shows the pet again.
  await page.keyboard.press('Escape');
  await expect(page.locator('.pet-card')).toBeVisible();
  await expect(current).toHaveText('Coop');
});
