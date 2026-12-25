// Stills of the soft art, for looking at: `node scripts/soft-stills.mjs <out-dir>`. Starts vite on a free port, saves
// each still the dev gallery offers (`/?still=<name>#/dev/sprites`, its names from `?still=list`) as <name>.png, then
// opens the world itself at 360x740 (a fresh coop with tests/fixtures/backup.m21.json restored) and saves world-<area>.png
// for each area. Stills are taken at a device pixel ratio of STILLS_DPR (default 2, a phone's).
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/soft-stills.mjs <out-dir>');
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const dpr = Number(process.env.STILLS_DPR ?? 2);

const freePort = () => new Promise((resolve, reject) => {
  const s = netServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

const port = await freePort();
const server = await createServer({ server: { port, strictPort: true, host: '127.0.0.1' }, logLevel: 'error', clearScreen: false });
await server.listen();
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch();
const saved = [];
try {
  const gallery = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: dpr });
  const page = await gallery.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${base}/?still=list#/dev/sprites`);
  const names = JSON.parse(await page.locator('[data-still-list]').textContent({ timeout: 60_000 }));
  for (const name of names) {
    await page.goto(`${base}/?still=${name}#/dev/sprites`);
    const still = page.locator(`canvas[data-still="${name}"][data-ready]`);
    await still.waitFor({ timeout: 60_000 });
    const path = join(out, `${name}.png`);
    await still.screenshot({ path });
    saved.push(path);
  }
  await gallery.close();

  // The world itself: onboard on a fake clock (the egg must hatch), restore the fixture, then look with the real clock.
  const viewport = { width: 360, height: 740 };
  const setupContext = await browser.newContext({ viewport, timezoneId: 'UTC' });
  const setup = await setupContext.newPage();
  await setup.clock.install();
  await setup.goto(`${base}/`);
  await setup.getByLabel('Name your coop').fill('Stills barn');
  await setup.getByRole('button', { name: 'Start' }).click();
  await setup.getByText('Your first egg is getting cosy.').waitFor();
  await setup.clock.fastForward('11:00');
  await setup.getByText(/^Say hi to/).waitFor();
  await setup.getByRole('button', { name: 'Continue' }).click();
  await setup.getByRole('button', { name: 'Done', exact: true }).click();
  await setup.goto(`${base}/#/settings`);
  await setup.locator('input[type=file]').setInputFiles({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: readFileSync('tests/fixtures/backup.m21.json') });
  await setup.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
  await setup.getByText('Backup restored.').waitFor();
  const state = await setupContext.storageState({ indexedDB: true });
  await setupContext.close();

  const world = await browser.newContext({ viewport, deviceScaleFactor: dpr, timezoneId: 'UTC', storageState: state });
  const wp = await world.newPage();
  wp.on('pageerror', (e) => console.error('page error:', e.message));
  await wp.goto(`${base}/#/`);
  const canvas = wp.locator('canvas.world-canvas');
  await canvas.waitFor();
  // A restored coop has no keeper yet, so the world asks for one: close the creator (Later) to see the ground.
  const later = wp.getByRole('button', { name: 'Close', exact: true });
  if (await later.isVisible().catch(() => false)) await later.click();
  const places = async (name) => {
    await wp.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
    await wp.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name, exact: true }).click();
  };
  for (const [area, go] of [['yard', null], ['meadow', 'Go to the Meadow'], ['orchard', 'Go to the Orchard']]) {
    if (go) {
      if ((await canvas.getAttribute('data-area')) !== 'yard') await places('Go to the Yard');
      await places(go);
    }
    await wp.waitForFunction((a) => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === a, area);
    await wp.waitForTimeout(1500);
    const path = join(out, `world-${area}.png`);
    await wp.screenshot({ path });
    saved.push(path);
  }
  await world.close();
} finally {
  await browser.close();
  await server.close();
}
console.log(saved.join('\n'));
