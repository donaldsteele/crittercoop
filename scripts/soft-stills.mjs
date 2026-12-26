// Stills of the soft art, for looking at: `node scripts/soft-stills.mjs <out-dir> [name-prefix ...]`. Starts vite on a
// free port, saves each still the dev gallery offers (`/?still=<name>#/dev/sprites`, its names from `?still=list`) as
// <name>.png, then opens the world itself at 360x740 (a fresh coop with tests/fixtures/backup.m21.json restored) and
// saves world-<area>.png for each area; before that, the keeper creator the world opens with (world-creator.png, and
// its walking preview alone as world-creator-preview.png); after them, the decor picker (Places → Decorate → Yard 3:
// world-decor-picker.png, its icons alone as world-decor-icons.png), the Yard with the Hay Bale placed there
// (world-decor-placed.png) and the picker again with it chosen (world-decor-pressed.png, its icons as
// world-decor-pressed-icons.png). The gallery's keeper stills (keeper*) are the keeper sheets at true size, 2x and the
// walk at 6x, and keepers standing in the Yard at phone size; its decor stills (decor*) are every piece at its true 24
// px icon size on grass, a button and a pressed button, at 72 px, and the Yard with all ten spots filled. Each sheet of
// soft things (a still named things*) also gets a greyscale copy, <name>-grey.png, to check that state pairs differ in
// shape and lightness, not only in hue. Its motion stills (motion*) are contact strips of the phone's view with ambient
// motion on, six frames a second apart (or five seconds apart, -slow), and the still Yard with reduced motion at two
// times (motion-still-yard-a and -b), which the script compares pixel for pixel and reports as the same or not. Its pet
// stills (pet-*) are, per species with soft art, old beside new for each form (pet-compare-<key>-<form>, 6x), every
// frame and pattern (pet-sheet-<key>, 3x), true sizes on grass (pet-true-<key>, with an enlarged copy -x4.png so each
// device pixel shows), pets in the Yard at phone size (pet-yard-<key>) and the pet card (pet-card-<key>); then the
// kit's parts (pet-parts) and every soft species together, with their silhouettes (pet-all, also enlarged -x4.png). Its
// egg stills (egg-*) are old above soft for every egg at 6x (egg-sheet), every egg at true size (egg-true) and the nest
// with 1 to 4 eggs (egg-nest), both also enlarged -x4.png, and the Yard at phone size with eggs in the nest (egg-yard-*). Name
// prefixes, when given, keep only the stills whose names start with one of
// them (`world` keeps the world shots, `world-decor` only the decor picker's). Stills are taken at a device pixel ratio
// of STILLS_DPR (default 2, a phone's).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { createServer } from 'vite';

const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/soft-stills.mjs <out-dir>');
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const dpr = Number(process.env.STILLS_DPR ?? 2);
const only = process.argv.slice(3);
const wanted = (name) => !only.length || only.some((p) => name.startsWith(p));

/** A greyscale copy of a PNG (Rec. 709 luma), so colour is no help in telling things apart. */
function greyCopy(from, to) {
  const png = PNG.sync.read(readFileSync(from));
  for (let i = 0; i < png.data.length; i += 4) {
    const y = Math.round(0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2]);
    png.data[i] = png.data[i + 1] = png.data[i + 2] = y;
  }
  writeFileSync(to, PNG.sync.write(png));
}

/** A copy of a PNG enlarged `z` times, nearest neighbour: every device pixel of a true-size still made visible. */
function enlarged(from, to, z) {
  const src = PNG.sync.read(readFileSync(from));
  const big = new PNG({ width: src.width * z, height: src.height * z });
  for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) {
    const i = (y * big.width + x) * 4, j = (Math.floor(y / z) * src.width + Math.floor(x / z)) * 4;
    for (let c = 0; c < 4; c++) big.data[i + c] = src.data[j + c];
  }
  writeFileSync(to, PNG.sync.write(big));
}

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
  for (const name of names.filter(wanted)) {
    // a contact strip is six phone views wide: give it the room
    await page.setViewportSize(name.startsWith('motion') ? { width: 2240, height: 760 } : { width: 900, height: 900 });
    await page.goto(`${base}/?still=${name}#/dev/sprites`);
    const still = page.locator(`[data-still="${name}"][data-ready]`);
    await still.waitFor({ timeout: 60_000 });
    const path = join(out, `${name}.png`);
    await still.screenshot({ path });
    saved.push(path);
    if (name.startsWith('pet-true') || name === 'pet-all' || name === 'egg-true' || name === 'egg-nest') {
      const big = join(out, `${name}-x4.png`);
      enlarged(path, big, 4);
      saved.push(big);
    }
    if (name.startsWith('things')) {
      const grey = join(out, `${name}-grey.png`);
      greyCopy(path, grey);
      saved.push(grey);
    }
  }
  await gallery.close();
  if (wanted('motion-still')) {
    const [a, b] = ['a', 'b'].map((k) => PNG.sync.read(readFileSync(join(out, `motion-still-yard-${k}.png`))));
    const same = a.width === b.width && a.height === b.height && Buffer.compare(a.data, b.data) === 0;
    console.log(`reduced motion: motion-still-yard-a and -b are ${same ? 'the same, pixel for pixel' : 'DIFFERENT'}`);
    if (!same) process.exitCode = 1;
  }

  if (['world-creator', 'world-yard', 'world-meadow', 'world-orchard', 'world-decor'].some(wanted)) {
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
    // A restored coop has no keeper yet, so the world asks for one: look at the creator, then close it to see the ground.
    const preview = wp.locator('canvas.keeper-preview');
    if (wanted('world-creator') && await preview.waitFor({ timeout: 10_000 }).then(() => true, () => false)) {
      await wp.waitForTimeout(500);
      const shot = join(out, 'world-creator.png');
      await wp.screenshot({ path: shot });
      saved.push(shot);
      const alone = join(out, 'world-creator-preview.png');
      await preview.screenshot({ path: alone });
      saved.push(alone);
    }
    const later = wp.getByRole('button', { name: 'Close', exact: true });
    await later.waitFor({ timeout: 10_000 }).catch(() => {});
    if (await later.isVisible().catch(() => false)) await later.click();
    const places = async (name) => {
      await wp.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
      await wp.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name, exact: true }).click();
    };
    for (const [area, go] of [['yard', null], ['meadow', 'Go to the Meadow'], ['orchard', 'Go to the Orchard']]) {
      if (!wanted(`world-${area}`)) continue;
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
    if (wanted('world-decor')) {
      if ((await canvas.getAttribute('data-area')) !== 'yard') await places('Go to the Yard');
      await wp.waitForFunction(() => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === 'yard');
      const shot = async (name, what = wp) => {
        const path = join(out, `${name}.png`);
        await what.screenshot({ path });
        saved.push(path);
      };
      const openSpot = async (label) => {
        await places('Decorate');
        await wp.getByRole('group', { name: 'Spots' }).getByRole('button', { name: label, exact: true }).click();
        await wp.locator('.decor-pick canvas.decor-icon').first().waitFor();
        // the restore's toasts (5 s each) would cover the panel
        await wp.waitForFunction(() => !document.querySelector('.toast-stack .toast'), null, { timeout: 30_000 }).catch(() => {});
        await wp.waitForTimeout(800);
      };
      await openSpot('Yard 3: empty');
      await shot('world-decor-picker');
      await shot('world-decor-icons', wp.locator('.decor-pick'));
      await wp.locator('.decor-pick').getByRole('button', { name: /^Hay Bale/ }).click();
      await wp.getByRole('button', { name: 'Close', exact: true }).click();
      await wp.waitForTimeout(1500);
      await shot('world-decor-placed');
      await openSpot('Yard 3: Hay Bale');
      await shot('world-decor-pressed');
      await shot('world-decor-pressed-icons', wp.locator('.decor-pick'));
    }
    await world.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(saved.join('\n'));
