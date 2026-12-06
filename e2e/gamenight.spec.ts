import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

/** Pick a move, then Done. */
async function pick(page: Page, move: string): Promise<void> {
  await expect(page.locator('.live-tell')).toHaveText(/^.+'s player, pick a move\. .+'s player, look away\.$/);
  await page.getByRole('group', { name: 'Your move' }).getByRole('button', { name: move }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

/** Skip a round's fight playback (round 3 has a finale too) until `next` shows. */
async function skipFight(page: Page, next: ReturnType<Page['getByRole']>): Promise<void> {
  await expect(async () => {
    const skip = page.getByRole('button', { name: 'Skip' });
    if ((await skip.count()) > 0) await skip.click({ timeout: 500 });
    await expect(next).toBeVisible({ timeout: 500 });
  }).toPass();
}

test('a friend joins by entry link, a 2-pet tournament is played on the host phone, and trophies record once', async ({ browser }) => {
  // 1. Two phones, each with a coop and one hatched pet.
  const host = await freshPage(browser);
  const hostPetId = await onboard(host, 'Sunny barn');
  const hostPet = await petHeader(host);
  const friend = await freshPage(browser);
  await onboard(friend, 'Moon barn');
  const friendPet = await petHeader(friend);

  // 2. The friend opens Join game night and shows their pet's entry link.
  await friend.goto('/#/gamenight');
  await friend.getByRole('button', { name: /^Join game night/ }).click();
  await expect(friend).toHaveURL(/#\/gamenight\/join$/);
  await friend.getByRole('region', { name: 'Pick a pet' }).getByRole('button', { name: new RegExp(friendPet.name) }).click();
  await expect(friend.getByText('Show this to the host')).toBeVisible();
  const entryLink = (await friend.getByTestId('entry-link').textContent())!.trim();
  expect(entryLink).toMatch(/#\/join\/[A-Za-z0-9_-]{20,}$/);

  // 3. The host pastes it, adds their own pet and starts.
  await host.goto('/#/gamenight');
  await host.getByRole('button', { name: /^Host a tournament/ }).click();
  await expect(host).toHaveURL(/#\/gamenight\/host$/);
  await host.getByLabel('Paste link').fill(entryLink);
  await host.getByRole('button', { name: 'Add from link' }).click();
  const entrants = host.getByRole('region', { name: 'Entrants' });
  await expect(entrants.getByText(friendPet.name, { exact: true })).toBeVisible();
  await host.getByRole('region', { name: 'Add one of mine' }).getByRole('button', { name: new RegExp(hostPet.name) }).click();
  await expect(entrants.getByRole('heading', { name: 'In the bracket (2/8)' })).toBeVisible();
  await host.getByRole('button', { name: 'Start' }).click();

  // 4. Three rounds: a pick, the cover screen, the other pick, then the round's fight.
  const moves = ['Pounce', 'Guard', 'Trick'];
  for (let round = 1; round <= 3; round++) {
    await expect(host.getByRole('heading', { name: `Round ${round} of 3` })).toBeVisible();
    await pick(host, moves[round - 1]!);
    await expect(host.getByRole('heading', { name: /^Pass the phone to .+'s player$/ })).toBeVisible();
    await host.getByRole('button', { name: /^I'm .+'s player$/ }).click();
    await pick(host, moves[round % 3]!);
    const after = round < 3 ? host.getByRole('heading', { name: `Round ${round + 1} of 3` }) : host.getByRole('heading', { name: / wins!$/ });
    await skipFight(host, after);
  }

  // 5. The final's winner, then the champion screen with the trophy link.
  await host.getByRole('button', { name: 'See the champion' }).click();
  await expect(host.getByRole('heading', { name: 'Champion of Game night' })).toBeVisible();
  await expect(host.getByText("Your pets' results are on their pages.")).toBeVisible();
  const trophyLink = (await host.getByTestId('trophy-link').textContent())!.trim();
  expect(trophyLink).toMatch(/#\/trophy\/[A-Za-z0-9_-]{20,}$/);

  // 6. The host's pet page shows its result.
  await host.goto(`/#/pet/${hostPetId}`);
  await expect(host.getByText(/^(Game night champion ×1|Played Game night ×1 · best: runner-up)$/)).toBeVisible();

  // 7. The friend opens the trophy link: one result line. A second time: Already recorded.
  await friend.goto(trophyLink);
  const line = new RegExp(`^${friendPet.name} (was Champion of Game night|made the runner-up at Game night) \\(2 pets\\)`);
  await expect(friend.getByText(line)).toBeVisible();
  await expect(friend.getByText('Already recorded')).toHaveCount(0);
  await friend.goto('/#/gamenight');
  await friend.goto(trophyLink);
  await expect(friend.getByText('Already recorded')).toBeVisible();
  await expect(friend.getByText(line)).toHaveCount(0);
});

test('two-player Match plays to the end and shows a result card', async ({ browser }) => {
  // 1. A coop with two pets: its own and an adopted copy of a friend's.
  const page = await freshPage(browser);
  await onboard(page, 'Sunny barn');
  const friend = await freshPage(browser);
  const friendPetId = await onboard(friend, 'Moon barn');
  await friend.getByRole('button', { name: 'Share' }).click();
  await friend.getByRole('button', { name: /Send a copy/ }).click();
  const copyLink = (await friend.getByTestId('share-link').textContent())!.trim();
  await page.goto(copyLink);
  await page.getByRole('button', { name: 'Adopt' }).click();
  await expect(page).toHaveURL(new RegExp(`#/pet/${friendPetId}$`));

  // 2. Game night, Two-player games, Match; each player picks a pet; Start.
  await page.goto('/#/gamenight');
  await page.getByRole('button', { name: /^Two-player games/ }).click();
  await page.getByRole('group', { name: 'Two-player games' }).getByRole('link', { name: 'Match' }).click();
  await expect(page).toHaveURL(/#\/gamenight\/play\/match$/);
  for (const n of [1, 2]) {
    await expect(page.getByRole('heading', { name: `Player ${n}, pick your pet` })).toBeVisible();
    await page.locator('button.duo-pick').first().click();
  }
  await page.getByRole('button', { name: 'Start' }).click();

  const cards = page.getByRole('group', { name: 'Cards' }).getByRole('button', { name: /^Card \d+, / });
  await expect(cards).toHaveCount(12);
  await expect(page.getByText(/'s turn$/)).toBeVisible();
  const label = async (i: number): Promise<string> => (await cards.nth(i).getAttribute('aria-label'))!;
  const turn = async (i: number): Promise<string> => {
    await cards.nth(i).click();
    await expect(cards.nth(i)).not.toHaveAttribute('aria-label', /face down$/);
    return (await label(i)).split(', ')[1]!;
  };

  // 3. Pass one: turn pairs (0,1), (2,3) … (10,11) to learn every face; a miss turns back and passes the turn.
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

  // 4. Pass two: each face's two unmatched cards, listed first since the grid goes away with the last pair.
  const todo: number[] = [];
  for (let k = 0; k < 12; k++) if (!(await label(k)).endsWith(', matched')) todo.push(k);
  for (const face of new Set(todo.map((k) => faces[k]))) {
    for (const k of todo.filter((j) => faces[j] === face)) await cards.nth(k).click();
  }

  // 5. The result card: a winner or a draw, with Rematch and Back.
  await expect(page.getByRole('heading', { name: /( wins!|It's a draw!)$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();
});
