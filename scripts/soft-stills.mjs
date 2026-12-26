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
// with 1 to 4 eggs (egg-nest), both also enlarged -x4.png, and the Yard at phone size with eggs in the nest (egg-yard-*). Its
// hat stills (hat-*) are the 22 icons, old above soft (hat-icons, also -x4.png), old above soft on the fox, owl, slime and
// bogalotl (hat-compare-<key>), every hat in every frame on them (hat-on-<key>-<stage>), one hat on every species
// (hat-all-<hat>), true sizes (hat-true, also -x4.png), flipped pets, the tightest room (hat-room: every species hopping
// on the pet page's canvas, the paint over its top counted) and faces, and the Yard; then, in the
// app (app-hats-*: a copy of tests/fixtures/save.m21.json restored, its fox and owl in hats), the Yard, the pet page and
// its hat picker (app-hats-yard, app-hats-pet, app-hats-picker and the picker alone, app-hats-picker-icons), the Journal's
// titles (app-hats-titles, the whole page; the chef's and explorer's rows -chef, -explorer) and the festival stall four
// weeks on, paying the sun hat (app-hats-festival, its prize alone -prize). Its icon stills (icon-*) are the overlays,
// spar icons and trip icons, old above soft at 8x (icon-sheet), at true size on the grounds they show on (icon-true, also
// -x4.png), in the Coop's Scene (icon-scene) and in the real SparFight at a spar's beats, shot with reduced motion so
// each icon holds still (icon-spar), and the real MoveIcon in a plan and in a locked plan's frame (icon-moves); then, in the app (app-icons-*: a copy of save.m21.json restored, Rowan asleep, Hush
// a hopper and a copy of Hush, Wisp, run away), the report card (app-icons-report), the pet page with the zzz and with
// the heart (app-icons-pet-zzz, app-icons-pet-heart, each canvas alone -canvas), the signpost and the note where a pet
// should be (app-icons-signpost, app-icons-runaway), the note (app-icons-note), the trip picker (app-icons-quest, the
// first place alone -place), the Journal's trinkets (app-icons-journal) and the spar plan, Pounce, Guard, Trick
// (app-icons-spar-plan). Its game stills (game-*) are the game sprites, old above soft at 8x (game-sheet), at 16, 32
// and 48 CSS px on the grounds they show on (game-true, also -x4.png), and the four games' own backdrops with what they
// draw over them (game-fields); then, in the app (app-games-*: a copy of save.m21.json restored, Rowan rested), the Play
// screen (app-games-play), each of the twelve games a moment into a round (app-games-<game>, a canvas game's canvas
// alone -canvas) and two two-player games (app-games-duo-match, app-games-duo-bop). Its scene stills (scene-*) are the
// Coop's backdrop in each season and seasons off with no festival and each festival's decoration (scene-looks-<season>,
// scene-looks-off), the real Coop in each with one pet and four, with and without a festival (scene-coop-<season>), full
// coops at the canvas edge (scene-coop-full), the arena props old above soft at 4x (scene-arena-props), the arena with
// each prop (scene-arena), the backdrop at the pet page's, Hop's and Snack Catch's sizes (scene-sizes) and postcards of
// the yard in each season and of each trip spot (scene-postcards-yard, scene-postcards-spots); then, in the app
// (app-scene-*: a copy of save.m21.json restored, its sitter on and four chonky adults at home), the sitter's Coop
// (app-scene-sitter, the canvas alone -canvas) and, after I'm back, a yard postcard (app-scene-postcard) and the pet
// page (app-scene-pet, -canvas). Name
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
    // a contact strip is six phone views wide, and the hat sheets are wide too: give them the room
    await page.setViewportSize(name.startsWith('motion') ? { width: 2240, height: 760 } : name.startsWith('hat-') ? { width: 3000, height: 1400 } : name.startsWith('icon-') ? { width: 1100, height: 1900 } : name.startsWith('game-') ? { width: 3400, height: 1300 } : name.startsWith('scene-') ? { width: 1600, height: 1400 } : { width: 900, height: 900 });
    await page.emulateMedia({ reducedMotion: name === 'icon-spar' ? 'reduce' : 'no-preference' });
    await page.goto(`${base}/?still=${name}#/dev/sprites`);
    const still = page.locator(`[data-still="${name}"][data-ready]`);
    await still.waitFor({ timeout: 60_000 });
    const path = join(out, `${name}.png`);
    await still.screenshot({ path });
    saved.push(path);
    if (name === 'hat-room') {
      // the magenta bands over each canvas are outside it: any other colour there is paint the canvas would cut off
      const png = PNG.sync.read(readFileSync(path));
      const magenta = (i) => png.data[i] === 255 && png.data[i + 1] === 0 && png.data[i + 2] === 255;
      let bandRows = 0, cut = 0;
      for (let y = 0; y < png.height; y++) {
        if (!magenta(y * png.width * 4)) continue;
        bandRows++;
        for (let x = 0; x < png.width; x++) if (!magenta((y * png.width + x) * 4)) cut++;
      }
      console.log(`hat-room: ${cut} px of paint above the canvas top in ${bandRows} band rows${cut ? ' (CUT OFF)' : ''}`);
      if (cut) process.exitCode = 1;
    }
    if (name.startsWith('pet-true') || name === 'pet-all' || name === 'egg-true' || name === 'egg-nest' || name === 'hat-true' || name === 'hat-icons' || name === 'icon-true' || name === 'icon-moves' || name === 'game-true') {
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
  if (wanted('app-hats')) {
    // A copy of save.m21.json (never the fixture), its sitter off (it would freeze the pets), its fox and owl in owned hats,
    // restored on a phone whose clock reads the save's time, as e2e/areas.spec.ts does.
    const save = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
    delete save.coop.sitter;
    save.coop.pets['7f0c7f0c0001'].life.hat = 21; // Rowan, an adult fox: the Bobble Hat
    save.coop.pets['7ea17ea10002'].life.hat = 3; // Hush, a small adult owl: the Bandana
    const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) };
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: dpr, timezoneId: 'UTC' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.clock.install({ time: save.savedAt + 60_000 });
    await page.goto(`${base}/`);
    await page.getByLabel('Name your coop').fill('Stills barn');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByText('Your first egg is getting cosy.').waitFor();
    await page.clock.fastForward('11:00');
    await page.getByText(/^Say hi to/).waitFor();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.goto(`${base}/#/settings`);
    await page.locator('input[type=file]').setInputFiles(backup);
    await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Backup restored.').waitFor();
    const shot = async (name, what = page) => {
      const path = join(out, `${name}.png`);
      await what.screenshot({ path });
      saved.push(path);
    };
    const settle = async () => {
      // the restore's toasts would cover the view
      await page.waitForFunction(() => !document.querySelector('.toast-stack .toast'), null, { timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(1500);
    };
    await page.goto(`${base}/#/`);
    await page.locator('canvas.world-canvas').waitFor();
    await settle();
    await shot('app-hats-yard');
    await page.goto(`${base}/#/pet/7f0c7f0c0001`);
    // Rowan is back from a trip: read the report first, then the pet card shows
    const nice = page.getByRole('button', { name: 'Nice!' });
    if (await nice.waitFor({ timeout: 5_000 }).then(() => true, () => false)) await nice.click();
    await page.getByRole('button', { name: 'Change hat' }).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle();
    await shot('app-hats-pet');
    await page.getByRole('button', { name: 'Change hat' }).click();
    const picker = page.getByRole('group', { name: 'Choose a hat' });
    await picker.waitFor();
    await picker.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await shot('app-hats-picker');
    await shot('app-hats-picker-icons', picker);
    // the hats the titles pay, on the Journal's cream panel, the whole page
    await page.goto(`${base}/#/journal/titles`);
    await page.locator('.title-hat canvas.hat-icon').first().waitFor();
    await page.waitForTimeout(800);
    const titles = join(out, 'app-hats-titles.png');
    await page.screenshot({ path: titles, fullPage: true });
    saved.push(titles);
    // the pale hats' rows alone: the chef's hat (Head Chef) and the explorer's hat (Explorer)
    for (const [title, name] of [['Head Chef', 'chef'], ['Explorer', 'explorer']]) {
      const row = page.locator('li.title-row').filter({ has: page.getByText(title, { exact: true }) }).locator('.title-hat');
      await row.scrollIntoViewIfNeeded();
      await shot(`app-hats-titles-${name}`, row);
    }
    // the festival stall four weeks on, when the festival pays the sun hat (FESTIVAL_CYCLE[4]); the app is reloaded there
    await page.clock.setSystemTime(save.savedAt + 28 * 86_400_000 + 60_000);
    await page.goto(`${base}/#/festival`);
    await page.reload();
    await page.locator('.festival-prize canvas.hat-icon').first().waitFor();
    // four weeks away leave a stack of welcome-back toasts over the stall: hidden for the still
    await page.addStyleTag({ content: '.toast-stack { display: none !important; }' });
    await page.waitForTimeout(1500);
    await shot('app-hats-festival');
    await shot('app-hats-festival-prize', page.locator('.festival-prize').first());
    await context.close();
  }
  if (wanted('app-icons')) {
    // A copy of save.m21.json (never the fixture), its sitter off: Rowan asleep (the zzz; he has a report waiting), Hush
    // home and a hopper (the heart), Tumble out on its trip (the signpost) and Wisp, a copy of Hush, run away (the note).
    const save = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
    delete save.coop.sitter;
    const pets = save.coop.pets;
    const rowan = pets['7f0c7f0c0001'], hush = pets['7ea17ea10002'];
    rowan.life.sleeping = true;
    rowan.life.needs.energy = 10;
    hush.life.place = 'coop';
    hush.pet.genes.habit = 1;
    const wisp = JSON.parse(JSON.stringify(hush));
    wisp.pet.id = '7ea17ea10003';
    wisp.pet.name = 'Wisp';
    wisp.pet.seed = 7303;
    wisp.life.ranAwayAt = save.savedAt - 3_600_000;
    delete wisp.life.away;
    pets[wisp.pet.id] = wisp;
    const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) };
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: dpr, timezoneId: 'UTC' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.clock.install({ time: save.savedAt + 60_000 });
    await page.goto(`${base}/`);
    await page.getByLabel('Name your coop').fill('Stills barn');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByText('Your first egg is getting cosy.').waitFor();
    await page.clock.fastForward('11:00');
    await page.getByText(/^Say hi to/).waitFor();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    // the app may still be moving to the new pet's page: go to Settings until it shows
    const file = page.locator('input[type=file]');
    for (let i = 0; i < 5 && !(await file.count()); i++) {
      await page.goto(`${base}/#/settings`);
      await file.waitFor({ state: 'attached', timeout: 4_000 }).catch(() => {});
    }
    await file.setInputFiles(backup);
    await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Backup restored.').waitFor();
    await page.addStyleTag({ content: '.toast-stack { display: none !important; }' });
    const shot = async (name, what = page, fullPage = false) => {
      const path = join(out, `${name}.png`);
      await what.screenshot(fullPage ? { path, fullPage } : { path });
      saved.push(path);
    };
    const open = async (hash, ready) => {
      await page.goto(`${base}/${hash}`);
      await page.addStyleTag({ content: '.toast-stack { display: none !important; }' });
      await page.locator(ready).first().waitFor({ timeout: 15_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(1200);
    };
    const step = async (what, run) => {
      try { await run(); } catch (e) { console.error(`app-icons: ${what} failed: ${e.message.split('\n')[0]}`); process.exitCode = 1; }
    };
    await step('report and zzz', async () => {
      await open('#/pet/7f0c7f0c0001', '.report-card');
      await shot('app-icons-report', page.locator('.report-card'));
      await page.getByRole('button', { name: 'Nice!' }).click();
      await page.locator('canvas.scene').first().waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(1200);
      await shot('app-icons-pet-zzz');
      await shot('app-icons-pet-zzz-canvas', page.locator('canvas.scene').first());
    });
    await step('heart', async () => {
      // the hop's heart shows from 300 to 1300 ms of each 2400 ms, the pet's seed shifting it: hold the clock at 700
      const t = save.savedAt + 2 * 60_000;
      await page.clock.setFixedTime(t + ((700 - ((t + (hush.pet.seed % 10_000)) % 2400)) + 2400) % 2400);
      await open('#/pet/7ea17ea10002', 'canvas.scene');
      const nice = page.getByRole('button', { name: 'Nice!' });
      if (await nice.isVisible()) await nice.click();
      await page.waitForTimeout(800);
      await shot('app-icons-pet-heart');
      await shot('app-icons-pet-heart-canvas', page.locator('canvas.scene').first());
    });
    await step('signpost', async () => {
      await open('#/pet/ec3e93937b27', 'canvas.scene');
      await shot('app-icons-signpost', page.locator('canvas.scene').first());
    });
    await step('runaway', async () => {
      await open('#/pet/7ea17ea10003', 'canvas.scene');
      await shot('app-icons-runaway', page.locator('canvas.scene').first());
    });
    await step('note', async () => {
      await open('#/note/7ea17ea10003', 'canvas.note-icon');
      await shot('app-icons-note');
    });
    await step('quest', async () => {
      await open('#/quest/7ea17ea10002', 'canvas.place-icon');
      await shot('app-icons-quest', page, true);
      await shot('app-icons-quest-place', page.locator('.quest-place').first());
    });
    await step('journal', async () => {
      await open('#/journal/trinkets', 'canvas.journal-icon');
      await shot('app-icons-journal');
    });
    await step('spar plan', async () => {
      await open('#/spar/pet/7ea17ea10002', 'canvas.move-icon');
      // Pounce, Guard, Trick: each tap moves a round's move on by one
      await page.getByRole('button', { name: 'Round 2: Pounce' }).click();
      await page.getByRole('button', { name: 'Round 3: Pounce' }).click();
      await page.getByRole('button', { name: 'Round 3: Guard' }).click();
      await page.waitForTimeout(800);
      await shot('app-icons-spar-plan');
    });
    await context.close();
  }
  if (wanted('app-games')) {
    // A copy of save.m21.json (never the fixture), its sitter off, Rowan at home and rested: the Play screen, then each
    // of the twelve games a moment into a round (the clock runs), and two of the two-player games.
    const save = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
    delete save.coop.sitter;
    const rowan = save.coop.pets['7f0c7f0c0001'];
    rowan.life.sleeping = false;
    for (const k of Object.keys(rowan.life.needs)) rowan.life.needs[k] = 80;
    const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) };
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: dpr, timezoneId: 'UTC' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.clock.install({ time: save.savedAt + 60_000 });
    await page.goto(`${base}/`);
    await page.getByLabel('Name your coop').fill('Stills barn');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByText('Your first egg is getting cosy.').waitFor();
    await page.clock.fastForward('11:00');
    await page.getByText(/^Say hi to/).waitFor();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const file = page.locator('input[type=file]');
    for (let i = 0; i < 5 && !(await file.count()); i++) {
      await page.goto(`${base}/#/settings`);
      await file.waitFor({ state: 'attached', timeout: 4_000 }).catch(() => {});
    }
    await file.setInputFiles(backup);
    await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Backup restored.').waitFor();
    const hush = '.toast-stack { display: none !important; }';
    const shot = async (name, what = page, fullPage = false) => {
      const path = join(out, `${name}.png`);
      await what.screenshot(fullPage ? { path, fullPage } : { path });
      saved.push(path);
    };
    const open = async (hash) => {
      // reloaded, so a round left running on the same route starts over at its Ready card
      await page.goto(`${base}/${hash}`);
      await page.reload();
      await page.addStyleTag({ content: hush });
      await page.waitForTimeout(600);
    };
    const step = async (what, run) => {
      try { await run(); } catch (e) { console.error(`app-games: ${what} failed: ${e.message.split('\n')[0]}`); process.exitCode = 1; }
    };
    /** Starts a round (Start on the game's Ready card), lets it run `ms`, runs `during`, and shoots the page and its canvas. */
    const round = async (name, ms, during) => {
      await page.getByRole('button', { name: 'Start' }).click();
      await page.waitForTimeout(ms);
      if (during) await during();
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(name);
      const canvas = page.locator('canvas.game-canvas').first();
      if (await canvas.count()) await shot(`${name}-canvas`, canvas);
    };
    await step('play screen', async () => {
      await open('#/play/7f0c7f0c0001');
      await page.getByRole('button', { name: 'Play Snack Catch' }).waitFor();
      await page.waitForTimeout(800);
      await shot('app-games-play', page, true);
    });
    const games = [
      ['snack-catch', 'Snack Catch', 3000], ['hop', 'Hop', 3500], ['dance', 'Dance Off', 3500], ['visitors', 'Visitors', 2500],
      ['copy', 'Copy Me', 300], ['bop', 'Burrow Bop', 2500], ['stack', 'Rock Stack', 700], ['match', 'Match', 400],
    ];
    for (const [key, game, ms] of games) {
      await step(key, async () => {
        await open('#/play/7f0c7f0c0001');
        await page.getByRole('button', { name: `Play ${game}`, exact: true }).click();
        await round(`app-games-${key}`, ms, async () => {
          if (key === 'stack') {
            // two drops (Space), a moment apart, so a stack stands and a rock swings over it (a third tends to miss)
            for (let i = 0; i < 2; i++) {
              await page.keyboard.press('Space');
              await page.waitForTimeout(900);
            }
          }
          if (key === 'copy') await page.locator('.copy-pad.lit').waitFor({ timeout: 8_000 }); // the pet playing a pad
          if (key === 'match') {
            const cards = page.getByRole('button', { name: /^Card \d+, / });
            await cards.nth(0).click();
            await cards.nth(5).click();
            await page.waitForTimeout(250);
          }
        });
      });
    }
    for (const [key, ms] of [['berry-patch', 3000], ['pond', 1500], ['forage', 2500]]) {
      await step(key, async () => {
        await open(`#/kitchen/${key}`);
        await round(`app-games-${key}`, ms);
      });
    }
    await step('stir', async () => {
      await open('#/kitchen/cook/1');
      await round('app-games-stir', 1800);
    });
    for (const game of ['match', 'bop']) {
      await step(`duo ${game}`, async () => {
        await open(`#/gamenight/play/${game}`);
        for (let n = 0; n < 2; n++) {
          await page.locator('button.duo-pick').first().click();
          await page.waitForTimeout(300);
        }
        await page.getByRole('button', { name: 'Start' }).click();
        await page.waitForTimeout(game === 'bop' ? 2500 : 400);
        if (game === 'match') {
          const cards = page.getByRole('group', { name: 'Cards' }).getByRole('button', { name: /^Card \d+, / });
          await cards.nth(2).click();
          await cards.nth(7).click();
          await page.waitForTimeout(250);
        }
        await shot(`app-games-duo-${game}`, page, true);
      });
    }
    await context.close();
  }
  if (wanted('app-scene')) {
    // A copy of save.m21.json (never the fixture), its sitter on, and four chonky adults at home: Rowan, Hush (home from
    // the meadow), Tumble (home from its trip, grown) and a copy of Rowan, Bramble, of another species.
    const save = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
    const pets = save.coop.pets;
    const rowan = pets['7f0c7f0c0001'], hush = pets['7ea17ea10002'], tumble = pets['ec3e93937b27'];
    const bramble = JSON.parse(JSON.stringify(rowan));
    bramble.pet.id = '7f0c7f0c0004';
    bramble.pet.name = 'Bramble';
    bramble.pet.seed = 9123;
    bramble.pet.genes.speciesId = 3;
    pets[bramble.pet.id] = bramble;
    hush.life.place = 'coop';
    delete tumble.life.away;
    for (const e of [rowan, hush, tumble, bramble]) {
      e.pet.stage = 'adult';
      e.pet.genes.size = 'chonky';
      e.life.sleeping = false;
    }
    const backup = { name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) };
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: dpr, timezoneId: 'UTC' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.clock.install({ time: save.savedAt + 60_000 });
    await page.goto(`${base}/`);
    await page.getByLabel('Name your coop').fill('Stills barn');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByText('Your first egg is getting cosy.').waitFor();
    await page.clock.fastForward('11:00');
    await page.getByText(/^Say hi to/).waitFor();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const file = page.locator('input[type=file]');
    for (let i = 0; i < 5 && !(await file.count()); i++) {
      await page.goto(`${base}/#/settings`);
      await file.waitFor({ state: 'attached', timeout: 4_000 }).catch(() => {});
    }
    await file.setInputFiles(backup);
    await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Backup restored.').waitFor();
    const shot = async (name, what = page, fullPage = false) => {
      const path = join(out, `${name}.png`);
      await what.screenshot(fullPage ? { path, fullPage } : { path });
      saved.push(path);
    };
    const step = async (what, run) => {
      try { await run(); } catch (e) {
        console.error(`app-scene: ${what} failed: ${e.message.split('\n')[0]}`);
        process.exitCode = 1;
        await page.screenshot({ path: join(out, `app-scene-failed-${what.replace(/ /g, '-')}.png`) }).catch(() => {});
      }
    };
    await step('sitter', async () => {
      await page.goto(`${base}/#/`);
      await page.addStyleTag({ content: '.toast-stack { display: none !important; }' });
      await page.getByRole('heading', { name: 'Pet sitter' }).waitFor({ timeout: 15_000 });
      await page.locator('canvas.scene').first().waitFor();
      await page.waitForTimeout(1500);
      await shot('app-scene-sitter');
      await shot('app-scene-sitter-canvas', page.locator('canvas.scene').first());
    });
    await step('postcard', async () => {
      await page.getByRole('button', { name: "I'm back" }).click();
      await page.getByRole('heading', { name: 'Pet sitter' }).waitFor({ state: 'detached', timeout: 15_000 });
      await page.waitForTimeout(500);
      await page.goto(`${base}/#/pet/7f0c7f0c0001/postcard`);
      await page.reload();
      await page.addStyleTag({ content: '.toast-stack { display: none !important; }' });
      await page.locator('canvas').first().waitFor();
      await page.waitForTimeout(1500);
      await shot('app-scene-postcard', page, true);
    });
    await step('pet page', async () => {
      await page.getByRole('link', { name: 'Back to Rowan' }).click();
      // a report waiting shows first: read it, then the page
      await page.locator('.report-card, canvas.scene').first().waitFor({ timeout: 15_000 });
      const nice = page.getByRole('button', { name: 'Nice!' });
      if (await nice.isVisible().catch(() => false)) await nice.click();
      await page.locator('canvas.scene').first().waitFor({ timeout: 15_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(1500);
      await shot('app-scene-pet');
      await shot('app-scene-pet-canvas', page.locator('canvas.scene').first());
    });
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(saved.join('\n'));
