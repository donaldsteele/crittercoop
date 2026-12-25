import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { onboard, openPet, openPlace } from './helpers';

test.use({ viewport: { width: 360, height: 740 } });

const FIXTURE = 'tests/fixtures/save.m15.json';
type Entry = { pet: { name: string }; life: { place: string; away?: unknown; sleeping: boolean; needs: { energy: number }; lastPatAt?: number } };
type Save = { savedAt: number; coop: { pets: Record<string, Entry>; festival?: unknown } };
const baseSave = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Save;
const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A fresh UTC device whose clock reads `time`. */
async function deviceAt(browser: Browser, time: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = await context.newPage();
  await page.clock.install({ time });
  return page;
}

test('a fresh coop shows this week\'s festival and its screen', async ({ browser }) => {
  const page = await deviceAt(browser, Date.UTC(2026, 11, 23, 12)); // Wed 2026-12-23, week 2973
  await onboard(page, 'Fair barn');
  await page.goto('/#/');
  await openPlace(page, 'Noticeboard');
  await expect(page.getByText('This week: Snuggle Festival · 0/3')).toBeVisible();
  await page.getByRole('link', { name: 'See the festival' }).click();
  // #/festival opens the Meadow's festival stall (v0.21.0); the address settles on #/.
  await expect(page.getByRole('region', { name: 'Snuggle Festival' })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.festival-steps li')).toHaveCount(3);
  await expect(page.getByText('Prize: the Flower Crown')).toBeVisible();
  await expect(page.getByText(/Ends in 4 days/)).toBeVisible();
  await expect(page.getByText('Next week: Kitchen Fair')).toBeVisible();
});

test('finishing the festival pays the Flower Crown, which can be worn and shows in the diary', async ({ browser }) => {
  const save = JSON.parse(JSON.stringify(baseSave)) as Save;
  delete (save.coop as { sitter?: unknown }).sitter; // the fixture's pet sitter would freeze the pets
  save.coop.festival = { week: 2933, steps: [8, 9, 2] };
  const pet = Object.values(save.coop.pets).find((e) => e.life.place === 'coop' && !e.life.away);
  if (!pet) throw new Error('fixture has no pet in the Coop');
  pet.life.sleeping = false;
  pet.life.needs.energy = 100;
  delete pet.life.lastPatAt;

  const page = await deviceAt(browser, baseSave.savedAt + 30 * 60_000); // week 2933
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(asBackup(save));
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  await page.goto('/#/');
  await openPet(page, pet.pet.name);
  await page.getByRole('button', { name: `Pat ${pet.pet.name}` }).click();
  await expect(page.getByText('You finished the Snuggle Festival! You got the Flower Crown!')).toBeVisible();
  await page.getByRole('button', { name: 'Nice!' }).click(); // a trip report is waiting
  await page.getByRole('button', { name: /^(Choose a|Change) hat$/ }).click();
  await page.getByRole('button', { name: 'Flower Crown' }).click();
  await expect(page.getByText('Hat: Flower Crown')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Diary' }).getByText('We had the Snuggle Festival at the coop!')).toBeVisible();
  await page.goto('/#/');
  await openPlace(page, 'Noticeboard');
  await expect(page.getByText('This week: Snuggle Festival · Done!')).toBeVisible();
});
