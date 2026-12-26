import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { CoopState } from '../src/core/types';
import type { Route } from '../src/ui/router';
import { onboard } from './helpers';

// Soft art, phase 3: nothing a player can reach is drawn as pixel art. Every route in the router (src/ui/router.ts),
// with a save that has pets at home, out and run away, hats, a festival week and progress, reaches its own screen (one
// landmark each, never the crash screen), shows no element drawn pixelated (image-rendering: pixelated or
// crisp-edges; the QR code alone keeps its square modules), sets its text in Fredoka, and never asks for a sprite sheet
// or the old Pixelify Sans font.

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

type FixtureCode = { kind?: string; code?: string; payload?: { kind?: string; pet?: { name?: string } } };
/** The entry of `kind` in a frozen fixture file (only read). */
const entryOf = (file: string, kind: string): FixtureCode =>
  (JSON.parse(readFileSync(`tests/fixtures/${file}`, 'utf8')) as FixtureCode[]).find((c) => (c.kind ?? c.payload?.kind) === kind)!;
const codeOf = (file: string, kind: string): string => entryOf(file, kind).code!;
const petOf = (file: string, kind: string): string => entryOf(file, kind).payload!.pet!.name!;
const sparCode = (JSON.parse(readFileSync('tests/fixtures/spar.m5.json', 'utf8')) as { codes: string[] }[])[0]!.codes[0]!;

/** What shows that an address reached its own screen. */
type Sees = (page: Page) => Locator;
const h2 = (name: string | RegExp): Sees => (page) => page.getByRole('heading', { level: 2, name, exact: typeof name === 'string' });
const h3 = (name: string | RegExp): Sees => (page) => page.getByRole('heading', { level: 3, name, exact: typeof name === 'string' });
const text = (t: string | RegExp): Sees => (page) => page.getByText(t);
const area = (key: 'yard' | 'meadow'): Sees => (page) => page.locator(`canvas.world-canvas[data-area="${key}"]`);
const tab = (name: string): Sees => (page) => page.locator('.journal-tabs a[aria-current="page"]', { hasText: name });
/** A report a friend's pet came back from, so the thank-you screen shows its own heading. */
const thanked = m21.coop.reports!.find((r) => r.friend)!;

/** One address for each route the router knows (the dev gallery aside: it is not in a player's build), and its landmark. */
const ROUTES = {
  home: ['#/', area('yard')],
  backpack: ['#/backpack', h3('Backpack')],
  pet: [`#/pet/${ROWAN}`, h2(/^Rowan\b/)],
  diary: [`#/pet/${HUSH}/diary`, h2("Hush's diary")],
  postcard: [`#/pet/${HUSH}/postcard`, h2('Postcard of Hush')],
  adopt: ['#/adopt', h2('Adopt')],
  adoptCode: [`#/adopt/${codeOf('sharecodes.v1.json', 'copy')}`, h2(petOf('sharecodes.v1.json', 'copy'))],
  share: [`#/share/${HUSH}`, h2('Share Hush')],
  settings: ['#/settings', h2('Settings')],
  spar: [`#/spar/pet/${HUSH}`, h3('Plan')],
  sparCode: [`#/spar/${sparCode}`, h3(/^Pick a pet to spar with /)],
  quest: [`#/quest/${HUSH}`, h2('Where should Hush go?')],
  note: [`#/note/${WISP}`, (page) => page.getByRole('region', { name: "Wisp's note" })],
  play: [`#/play/${HUSH}`, h2('What should Hush play?')],
  combine: [`#/combine/${HUSH}`, h2('Combine Hush')],
  journal: ['#/journal', h3('Critters')],
  kitchenGame: ['#/kitchen/berry-patch', h2('Berry Patch')],
  cook: ['#/kitchen/cook/1', h2(/^Stir: /)],
  moveSend: ['#/move/send', h2('Move to a new phone')],
  moveReceive: ['#/move/receive', h2('Move a coop here')],
  gameNight: ['#/gamenight', (page) => page.getByRole('button', { name: /^Host a tournament/ })],
  gameNightJoin: ['#/gamenight/join', text('Join game night')],
  gameNightHost: ['#/gamenight/host', h3(/^In the bracket/)],
  gameNightTrophy: ['#/gamenight/trophy', (page) => page.getByRole('button', { name: 'Open trophy' })],
  joinCode: [`#/join/${codeOf('sharecodes.m12.json', 'entry')}`, text(/^This is a Game night entry\./)],
  trophyCode: [`#/trophy/${codeOf('sharecodes.m12.json', 'trophy')}`, text('None of your pets played in this Game night.')],
  duoGame: ['#/gamenight/play/match', h2('Match')],
  gift: ['#/gift', h2('Send a gift')],
  giftThanks: [`#/gift/thanks/${thanked.id}`, h2(/^A thank-you for /)],
  giftCode: [`#/gift/${codeOf('sharecodes.m14.json', 'gift')}`, h2('Gift')],
  teamCode: [`#/team/${codeOf('sharecodes.m14.json', 'team')}`, h3(`Who goes with ${petOf('sharecodes.m14.json', 'team')}?`)],
} satisfies Record<Exclude<Route['name'], 'devSprites'>, [string, Sees]>;

/** The other addresses the routes take: the Journal's tabs, the Kitchen's games, the duo games, a postcard by index and
 * the old screens' addresses that open the world at a place. */
const MORE: [string, Sees][] = [
  ['#/journal/recipes', tab('Recipes')], ['#/journal/trinkets', tab('Trinkets')], ['#/journal/family', h3('Your pets')],
  [`#/journal/family/${ROWAN.slice(0, 8)}`, h3("Rowan's family")], ['#/journal/titles', tab('Titles')],
  ['#/kitchen/pond', h2('Pond')], ['#/kitchen/forage', h2('Forage')], ['#/gamenight/play/copy', h2('Copy Me')],
  ['#/gamenight/play/bop', h2('Burrow Bop')], [`#/pet/${HUSH}/postcard/0`, h2('Postcard of Hush')],
  ['#/meadow', area('meadow')], ['#/kitchen', h3('Cooking pot')], ['#/decorate', h3('Decorate')], ['#/festival', h3(/Festival$/)],
];

/** What this page shows now: no element drawn pixelated outside the QR code, and the body's text in Fredoka. */
async function soft(page: Page, where: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const seen = await page.evaluate(() => ({
    pixelated: [...document.querySelectorAll('*')]
      .filter((el) => !el.closest('.qr') && ['pixelated', 'crisp-edges'].includes(getComputedStyle(el).imageRendering))
      .map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}`),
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
  for (const [hash, sees] of [...Object.values(ROUTES), ...MORE]) {
    await page.goto(`/${hash}`);
    // its own screen, not the Yard an unknown address falls back to, nor the crash screen
    await expect(sees(page).first(), `${hash}: its own screen`).toBeVisible();
    await expect(page.getByText('Something went wrong.'), `${hash}: no crash`).toHaveCount(0);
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
