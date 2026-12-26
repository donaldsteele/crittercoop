import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { getTrinketPerk } from '../src/data/trinketPerks';
import { onboard, storedCoop } from './helpers';

// The frozen M8 save: its coop has found one trinket (Pearl, id 15) and nobody wears it. Tumble is home in the Coop.
const save = JSON.parse(readFileSync('tests/fixtures/save.m8.json', 'utf8')) as {
  savedAt: number;
  coop: { pets: Record<string, { pet: { name: string } }> };
};
const tumbleId = Object.keys(save.coop.pets).find((id) => save.coop.pets[id]!.pet.name === 'Tumble')!;
const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save })) };
const PERK = getTrinketPerk(15)!.text;

test('a pet wears a found trinket, sees its perk, and still wears it after a reload', async ({ browser }) => {
  // 1. A fresh device whose clock reads 30 minutes after the fixture was saved, then the M8 save restored.
  const page = await (await browser.newContext()).newPage();
  await page.clock.install({ time: save.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  // 2. Open Tumble, who wears nothing yet, and choose the found trinket.
  await page.goto(`/#/pet/${tumbleId}`);
  await expect(page.getByText('Wearing: nothing')).toBeVisible();
  await page.getByRole('button', { name: 'Choose a trinket' }).click();
  await page.getByRole('group', { name: 'Choose a trinket' }).getByRole('button', { name: /^Pearl/ }).click();
  await expect(page.getByText('Wearing: Pearl')).toBeVisible();
  await expect(page.locator('.wearing-line', { hasText: 'Wearing:' })).toContainText(PERK);

  // 3. After a reload it is still worn. The screen updates before the write lands: wait until the stored save has it.
  await expect.poll(async () => ((await storedCoop(page))?.pets as Record<string, { life: { wearing?: number } }>)[tumbleId]?.life.wearing).toBe(15);
  await page.reload();
  await expect(page.getByText('Wearing: Pearl')).toBeVisible();
  await expect(page.locator('.wearing-line', { hasText: 'Wearing:' })).toContainText(PERK);
});
