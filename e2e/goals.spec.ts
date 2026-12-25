import { expect, test } from '@playwright/test';
import { freshPage, onboard, openPet, openPlace, petHeader } from './helpers';

test('the Coop shows three daily goals, and a finished Match leaves a Best on its card', async ({ browser }) => {
  const page = await freshPage(browser);
  await onboard(page, 'Goal barn');
  const { name } = await petHeader(page);

  // 1. The Coop screen: today's goals, three rows.
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Goal barn' })).toBeVisible();
  await openPlace(page, 'Noticeboard');
  const goals = page.getByRole('region', { name: "Today's goals" });
  await expect(goals.getByRole('heading', { name: "Today's goals" })).toBeVisible();
  await expect(goals.getByRole('listitem')).toHaveCount(3);

  // 2. Match played to the end with the keyboard (a few hours on, so there is Energy to spare). Match is fully
  // determined by the cards, so the score is always above 0; Hop's depends on a random course and when the pet gives up.
  await page.clock.fastForward('03:00:00');
  await openPet(page, name);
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
  // Pass one learns every face; pass two turns each face's two unmatched cards.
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

  // 3. Done (ignored for its first 400 ms), back to the list: Hop's card shows the best score.
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Match', exact: true }) });
  await expect(card.getByText(/^Best/)).toBeVisible();
});

test('toasts share one stack above the nav bar: a lone one sits low, several never overlap', async ({ browser }) => {
  const page = await freshPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await onboard(page, 'Stack barn');
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Stack barn' })).toBeVisible();
  // Forcing a real Bond toast and goal toast together is impractical here, so two-line toasts with the real classes
  // are added to the real stack element.
  const add = (cls: string, text: string): Promise<void> =>
    page.evaluate(
      ([c, t]) => {
        const p = document.createElement('p');
        p.className = `toast ${c} notch`;
        p.textContent = t;
        document.getElementById('toast-stack')!.appendChild(p);
      },
      [cls, text] as [string, string],
    );
  const long = 'Goal done: Send a pet exploring. +2 Honeycomb. All 3 done: +1 Berry Tart.';
  await add('goal', long);
  const nav = page.getByRole('navigation').first();
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const navTop = (await nav.boundingBox())!.y;
  const lone = await box('.toast.goal');
  expect(navTop - (lone.y + lone.height)).toBeLessThan(100);
  expect(navTop - (lone.y + lone.height)).toBeGreaterThanOrEqual(0);
  await add('bond', 'Hop and you are now Close! Hop and you are now Close! Hop and you are now Close!');
  const goal = await box('.toast.goal');
  const bond = await box('.toast.bond');
  const apart = goal.y + goal.height <= bond.y || bond.y + bond.height <= goal.y;
  expect(apart).toBe(true);
});
