import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { onboard } from './helpers';

const FIXTURE = 'tests/fixtures/save.m5.json';
type Entry = { pet: { name: string }; life: { sleeping: boolean; needs: { energy: number }; bond?: { value: number; day: number; gained: number } } };
const save = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { savedAt: number; coop: { pets: Record<string, Entry> } };
// The fixture is frozen, so shape this copy: Sorrel (adult, in the Coop) is rested and 3 Bond short of Close, and
// Cinder (adult, in the Coop) is fast asleep with no Bond yet.
for (const e of Object.values(save.coop.pets)) {
  if (e.pet.name === 'Sorrel') {
    e.life.needs.energy = 100;
    e.life.bond = { value: 23, day: 0, gained: 0 };
  }
  if (e.pet.name === 'Cinder') {
    e.life.needs.energy = 20;
    e.life.sleeping = true;
  }
}
/** The fixture is a raw save; a backup file carries the app marker too, as Back up writes it. */
const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save })) };

/** The pet page's Bond hearts: the value in "Bond: {Step}, {value} of 100", or 0 when none are shown. */
async function bondOf(page: Page): Promise<number> {
  const hearts = page.getByRole('img', { name: /^Bond: / });
  const m = /, (\d+) of 100$/.exec((await hearts.getAttribute('aria-label')) ?? '');
  expect(m, 'Bond hearts label').not.toBeNull();
  return Number(m![1]);
}

test('answer an encounter on an expedition and tuck in a sleeper, offline', async ({ browser }) => {
  // 1. A fresh device whose clock reads 30 minutes after the fixture was saved, then the shaped M5 save restored.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: save.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  // 2. Cached, then the network goes away.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oak barn' })).toBeVisible();

  // 3. Sorrel's page shows her Bond; from there to Mossy Woods.
  await page.locator('.pet-chip', { hasText: 'Sorrel' }).click();
  expect(await bondOf(page)).toBe(23);
  await page.getByRole('button', { name: 'Quest' }).click();
  await page.getByRole('button', { name: 'Go to Mossy Woods' }).click();
  await expect(page.getByText('is exploring Mossy Woods')).toBeVisible();

  // 4. On the way, the Coop asks for her: the banner shows once the first encounter's window opens (15 minutes at most).
  await page.goto('/#/');
  const banner = page.getByRole('link', { name: 'Sorrel needs you!' });
  for (let i = 0; i < 30 && (await banner.count()) === 0; i++) await page.clock.fastForward(30_000);
  await expect(banner).toBeVisible();

  // 5. The banner leads to the Quest screen: the situation, the countdown and the choices.
  await banner.click();
  await expect(page).toHaveURL(/#\/quest\//);
  await expect(page.getByRole('region', { name: "Sorrel's encounter" })).toBeVisible();
  await expect(page.getByText(/^Sorrel decides in \d+ min/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Toss a treat' })).toHaveCount(0); // no treats in stock
  // A fear offers only Comfort; any other encounter offers two stats. Take the first button either way.
  await page.locator('.quest-choices button').first().click();

  // 6. The result shows, and Bond crossing a step shows its toast.
  await expect(page.locator('.reward')).toHaveText(/^You (said (dash|push|think)|cheered|comforted Sorrel): .+/);
  await expect(page.getByText('Sorrel and you are now Close!')).toBeVisible();
  await expect(page.getByRole('region', { name: "Sorrel's encounter" })).toHaveCount(0);

  // 7. Back on the pet page the hearts read 3 higher.
  await page.goto('/#/');
  await expect(banner).toHaveCount(0);
  await page.locator('.pet-chip', { hasText: 'Sorrel' }).click();
  expect(await bondOf(page)).toBe(26);
  await expect(page.getByRole('img', { name: /^Bond: Close, 26 of 100$/ })).toBeVisible();

  // 8. Cinder is asleep and has no Bond yet: tucking in adds 2.
  await page.goto('/#/');
  await page.locator('.pet-chip', { hasText: 'Cinder' }).click();
  await page.getByRole('button', { name: 'Tuck in' }).click();
  await expect(page.getByText('Cinder snuggles in.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tuck in' })).toHaveCount(0);
  expect(await bondOf(page)).toBe(2);
  expect(failed).toEqual([]);
});
