import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

/** A fresh browser context with a fake clock, so eggs can hatch on demand. */
export async function freshPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  return page;
}

/** Name the coop, let the starter egg hatch (11 minutes) and wait for the greeting. */
export async function nameCoopAndHatch(page: Page, coopName: string): Promise<void> {
  await page.getByLabel('Name your coop').fill(coopName);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Your first egg is getting cosy.')).toBeVisible();
  await page.clock.fastForward('11:00');
  await expect(page.getByText(/^Say hi to/)).toBeVisible();
}

/** First launch through to the starter pet's page. Returns the pet's id. */
export async function onboard(page: Page, coopName: string): Promise<string> {
  await page.goto('/');
  await nameCoopAndHatch(page, coopName);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/pet\//);
  return petIdFromUrl(page);
}

export function petIdFromUrl(page: Page): string {
  const m = /#\/pet\/([^/]+)$/.exec(page.url());
  if (!m) throw new Error(`not on a pet page: ${page.url()}`);
  return m[1]!;
}

/** The pet page header: its name and "Species · Size". */
export async function petHeader(page: Page): Promise<{ name: string; species: string }> {
  const name = (await page.locator('.name-btn').textContent())!.trim();
  const sub = (await page.locator('.pet-card .sub').textContent())!;
  return { name, species: sub.split('·')[0]!.trim() };
}
