import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { CoopState } from '../src/core/types';
import type { Route } from '../src/ui/router';
import { onboard } from './helpers';

// Soft art, phase 3: nothing a player can reach is drawn as pixel art. Every route in the router (src/ui/router.ts),
// with a save that has pets at home, out and run away, hats, a festival week and progress, shows no element drawn
// pixelated (image-rendering: pixelated or crisp-edges; the QR code alone keeps its square modules), sets its text in
// Fredoka, and never asks for a sprite sheet or the old Pixelify Sans font.

test.use({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });

type Save = { revision: number; savedAt: number; coop: CoopState };
const m21 = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8')) as Save;
const ROWAN = '7f0c7f0c0001', HUSH = '7ea17ea10002', WISP = '7ea17ea10003';

/** save.m21.json (sitter off unless kept): Rowan home in his Party Hat with a report waiting, Hush in the meadow,
 * Tumble on a trip, and Wisp, a copy of Hush, run away (the note). The festival week and the garden are the fixture's. */
function seeded(keepSitter = false): Save {
  const save = JSON.parse(JSON.stringify(m21)) as Save;
  if (!keepSitter) delete (save.coop as Partial<CoopState>).sitter;
  const hush = save.coop.pets[HUSH]!;
  const wisp = JSON.parse(JSON.stringify(hush)) as typeof hush;
  wisp.pet.id = WISP;
  wisp.pet.name = 'Wisp';
  wisp.pet.seed = 7303;
  wisp.life.place = 'coop';
  wisp.life.ranAwayAt = save.savedAt - 3_600_000;
  delete wisp.life.away;
  save.coop.pets[WISP] = wisp;
  return save;
}
const asBackup = (save: Save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

/** A code of `kind` from a frozen fixture file (only read). */
const codeOf = (file: string, kind: string): string => {
  const list = JSON.parse(readFileSync(`tests/fixtures/${file}`, 'utf8')) as { kind?: string; code?: string; codes?: string[]; payload?: { kind?: string } }[];
  const hit = list.find((c) => (c.kind ?? c.payload?.kind) === kind);
  return hit!.code!;
};
const sparCode = (JSON.parse(readFileSync('tests/fixtures/spar.m5.json', 'utf8')) as { codes: string[] }[])[0]!.codes[0]!;

/** One address for each route the router knows (the dev gallery aside: it is not in a player's build). */
const ROUTES = {
  home: '#/',
  backpack: '#/backpack',
  pet: `#/pet/${ROWAN}`,
  diary: `#/pet/${HUSH}/diary`,
  postcard: `#/pet/${HUSH}/postcard`,
  adopt: '#/adopt',
  adoptCode: `#/adopt/${codeOf('sharecodes.v1.json', 'copy')}`,
  share: `#/share/${HUSH}`,
  settings: '#/settings',
  spar: `#/spar/pet/${HUSH}`,
  sparCode: `#/spar/${sparCode}`,
  quest: `#/quest/${HUSH}`,
  note: `#/note/${WISP}`,
  play: `#/play/${HUSH}`,
  combine: `#/combine/${HUSH}`,
  journal: '#/journal',
  kitchenGame: '#/kitchen/berry-patch',
  cook: '#/kitchen/cook/1',
  moveSend: '#/move/send',
  moveReceive: '#/move/receive',
  gameNight: '#/gamenight',
  gameNightJoin: '#/gamenight/join',
  gameNightHost: '#/gamenight/host',
  gameNightTrophy: '#/gamenight/trophy',
  joinCode: `#/join/${codeOf('sharecodes.m12.json', 'entry')}`,
  trophyCode: `#/trophy/${codeOf('sharecodes.m12.json', 'trophy')}`,
  duoGame: '#/gamenight/play/match',
  gift: '#/gift',
  giftThanks: `#/gift/thanks/${m21.coop.reports![0]!.id}`,
  giftCode: `#/gift/${codeOf('sharecodes.m14.json', 'gift')}`,
  teamCode: `#/team/${codeOf('sharecodes.m14.json', 'team')}`,
} satisfies Record<Exclude<Route['name'], 'devSprites'>, string>;

/** The other addresses the routes take: the Journal's tabs, the Kitchen's games, the duo games, a postcard by index and
 * the old screens' addresses that open the world at a place. */
const MORE = [
  '#/journal/recipes', '#/journal/trinkets', '#/journal/family', `#/journal/family/${ROWAN.slice(0, 8)}`, '#/journal/titles',
  '#/kitchen/pond', '#/kitchen/forage', '#/gamenight/play/copy', '#/gamenight/play/bop', `#/pet/${HUSH}/postcard/0`,
  '#/meadow', '#/kitchen', '#/decorate', '#/festival',
];

/** What this page shows now: no element drawn pixelated outside the QR code, and the body's text in Fredoka. */
async function soft(page: Page, where: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const seen = await page.evaluate(() => ({
    pixelated: [...document.querySelectorAll('*')]
      .filter((el) => !el.closest('.qr') && ['pixelated', 'crisp-edges'].includes(getComputedStyle(el).imageRendering))
      .map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}`),
    canvases: document.querySelectorAll('canvas').length,
    font: getComputedStyle(document.body).fontFamily,
    fredoka: [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Fredoka' && f.status === 'loaded'),
  }));
  expect(seen.pixelated, `${where}: drawn pixelated`).toEqual([]);
  expect(seen.font, `${where}: the body's font`).toMatch(/^"?Fredoka"?,/);
  expect(seen.fredoka, `${where}: Fredoka loaded`).toBe(true);
}

test('no route shows pixel art, every one is set in Fredoka, and nothing asks for a sprite sheet or the pixel font', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const asked: string[] = [];
  context.on('request', (r) => asked.push(r.url()));
  const page = await context.newPage();
  await page.clock.install({ time: m21.savedAt + 60_000 });

  // first launch
  await page.goto('/');
  await expect(page.getByLabel('Name your coop')).toBeVisible();
  await soft(page, 'onboarding');

  await onboard(page, 'Temp barn');
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(asBackup(seeded()));
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();

  const visited: string[] = [];
  for (const hash of [...Object.values(ROUTES), ...MORE]) {
    await page.goto(`/${hash}`);
    await expect(page.locator('#app > *').first()).toBeAttached();
    await page.waitForTimeout(250); // canvases make their first paints over a few frames
    await soft(page, hash);
    visited.push(hash);
  }
  expect(visited).toHaveLength(Object.keys(ROUTES).length + MORE.length);

  // the pet sitter's screen, which every other screen waits behind while it is on
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles(asBackup(seeded(true)));
  await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Pet sitter' })).toBeVisible();
  await soft(page, 'the sitter');

  const old = asked.filter((u) => /\/sprites\//.test(u) || /pixelify/i.test(u));
  expect(old).toEqual([]);
  await context.close();
});
