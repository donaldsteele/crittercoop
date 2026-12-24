import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { captionFromLine } from '../src/core/postcard';
import { freshPage, onboard, openPet, petHeader } from './helpers';

/** Play Match to the end with the keyboard (it is fully determined by the cards) and press Done. */
async function playMatch(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Play Match' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  const cards = page.getByRole('button', { name: /^Card \d+, / });
  await expect(cards).toHaveCount(12);
  const label = async (i: number): Promise<string> => (await cards.nth(i).getAttribute('aria-label'))!;
  const turn = async (i: number): Promise<string> => {
    await cards.nth(i).focus();
    await page.keyboard.press('Enter');
    await expect(cards.nth(i)).not.toHaveAttribute('aria-label', /face down$/);
    return (await label(i)).split(', ')[1]!;
  };
  const faces: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    let missed = true;
    for (const k of [i, i + 1]) {
      if ((await label(k)).endsWith(', matched')) {
        faces[k] = (await label(k)).split(', ')[1]!;
        missed = false;
        continue;
      }
      faces[k] = await turn(k);
    }
    if ((await label(i)).endsWith(', matched')) missed = false;
    if (missed) await page.clock.runFor(900);
  }
  const todo: number[] = [];
  for (let k = 0; k < 12; k++) if (!(await label(k)).endsWith(', matched')) todo.push(k);
  for (const face of new Set(todo.map((k) => faces[k]))) {
    for (const k of todo.filter((j) => faces[j] === face)) {
      await cards.nth(k).focus();
      await page.keyboard.press('Enter');
    }
  }
  await expect(page.getByRole('heading', { name: 'Match over!' })).toBeVisible();
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
}

test('a pet keeps a diary, shows it on its page and its own screen, and makes a postcard to save', async ({ browser }) => {
  const page = await freshPage(browser);
  const id = await onboard(page, 'Story barn');
  const { name } = await petHeader(page);

  // 1. The pet page has a Diary section with the arrival line.
  const diary = page.getByRole('region', { name: 'Diary' });
  await expect(diary.getByText(/^I hatched today!/)).toBeVisible();

  // 2. A Match played well enough for a medal adds a medal line.
  await page.goto('/#/');
  await page.clock.fastForward('03:00:00');
  await openPet(page, name);
  await playMatch(page);
  await page.goto(`/#/pet/${id}`);
  await expect(diary.getByText(/medal at Match/)).toBeVisible();

  // 3. Read the whole diary: the lines sit under a month heading.
  await diary.getByRole('button', { name: 'Read the whole diary' }).click();
  await expect(page).toHaveURL(new RegExp(`#/pet/${id}/diary$`));
  await expect(page.getByRole('heading', { name: `${name}'s diary` })).toBeVisible();
  const month = page.locator('section', { has: page.getByRole('heading', { level: 3 }) }).first();
  await expect(month.getByRole('heading', { level: 3 })).toHaveText(/\d{4}/);
  await expect(month.getByText(/^I hatched today!/)).toBeVisible();
  await expect(month.getByText(/medal at Match/)).toBeVisible();

  // 4. Postcard on the arrival row opens the postcard screen with that line as the caption.
  const row = page.getByRole('listitem').filter({ hasText: /^.*I hatched today!/ });
  const line = (await row.locator('.diary-line').textContent())!;
  await row.getByRole('button', { name: /^Postcard for / }).click();
  await expect(page).toHaveURL(new RegExp(`#/pet/${id}/postcard/\\d+$`));
  await expect(page.getByRole('heading', { name: `Postcard of ${name}` })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Caption' })).toHaveValue(captionFromLine(line));

  // 5. Without the share sheet the button saves a PNG.
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save picture' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

// The frozen v0.12.0 save: no pet has a diary.
const m12 = JSON.parse(readFileSync('tests/fixtures/save.m12.json', 'utf8')) as {
  savedAt: number;
  coop: { pets: Record<string, { pet: { name: string }; life: { diary?: unknown } }> };
};

test('a v0.12.0 save gets a diary started once, and not again after a reload', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.clock.install({ time: m12.savedAt + 30 * 60_000 });
  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...m12 })) };
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  // The fixture's coop is with the pet sitter; take the pets back first.
  await page.goto('/#/');
  await page.getByRole('button', { name: "I'm back" }).click();
  await page.getByRole('button', { name: /is back! See the report$/ }).click();
  await page.getByRole('button', { name: 'Nice!' }).click();
  await page.clock.runFor(10_000); // a few ticks

  const entries = Object.entries(m12.coop.pets);
  expect(entries.every(([, e]) => e.life.diary === undefined)).toBe(true);
  const [petId] = entries.find(([, e]) => e.pet.name === 'Tumble')!;
  await page.goto(`/#/pet/${petId}`);
  const started = page.getByText('I started a diary today!');
  await expect(started).toHaveCount(1);

  await page.reload();
  await expect(page.getByRole('region', { name: 'Diary' })).toBeVisible();
  await expect(started).toHaveCount(1);
});
