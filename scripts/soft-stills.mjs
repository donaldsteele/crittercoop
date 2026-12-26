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
// page (app-scene-pet, -canvas). Last, the tour (tour-*, phase 3's whole-game sweep): every route the router knows and
// its main states, in the app with a rich save (see the tour's own comment), at 360 px; then key screens with high
// contrast, Big text at 320 px, reduced motion, seasons off, each season, and at DPR 3. `tour` alone runs just it. Name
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
  if (only.length === 0 || only.some((p) => p.startsWith('tour') || 'tour'.startsWith(p))) {
    // The whole game, every route and its main states (soft art, phase 3, Task 7): `tour` (or a narrower prefix such as
    // `tour-games`) shoots each into tour-<name>.png at 360 x 740 and STILLS_DPR (2), then the same key screens with
    // high contrast, Big text at 320 px, reduced motion, seasons off, each season, and at DPR 3. The save is a copy of
    // tests/fixtures/save.m21.json (never the fixture), Big text off, every pet fed and rested, with more pets: at home
    // (the Coop's four places) Rowan back from a trip (his report waiting), Tumble out on a trip, Wisp run away (the
    // note) and Gale (a griffin three tiers up the League); in the Meadow Hush, Ember (an Emberfox, a hybrid with two
    // generations behind it), Wyrm (a Wyrmlotl baby) and Pip (a penguin in a crown wearing a trinket); every hat owned,
    // the garden's beds ripe, dry and empty, and the fixture's festival week.
    const tourWants = (name) => !only.length || only.some((p) => name.startsWith(p) || p.startsWith(name));
    const ROWAN = '7f0c7f0c0001', HUSH = '7ea17ea10002', TUMBLE = 'ec3e93937b27', WISP = '7ea17ea10003';
    const EMBER = 'a0d0a0d00013', WYRM = 'a0d0a0d00014', PIP = 'a0d0a0d00009', GALE = 'a0d0a0d00012';
    const DAY = 86_400_000;
    const fixtureCode = (file, kind) => JSON.parse(readFileSync(`tests/fixtures/${file}`, 'utf8')).find((c) => (c.kind ?? c.payload?.kind) === kind).code;
    /** The tour's save, `shiftDays` on (every time in it moved), in the hemisphere and with the settings asked for. */
    const tourSave = ({ shiftDays = 0, south = false, seasonsOff = false, sitter = false, comfort = {} } = {}) => {
      const fixture = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
      const shift = shiftDays * DAY, lo = fixture.savedAt - 3 * 365 * DAY, hi = fixture.savedAt + 365 * DAY;
      const moved = (v) => (Array.isArray(v) ? v.map(moved) : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moved(x)]))
        : typeof v === 'number' && v >= lo && v <= hi ? v + shift : v);
      const save = shift ? moved(fixture) : fixture;
      const c = save.coop, t = save.savedAt;
      if (!sitter) delete c.sitter;
      c.settings.comfort = comfort;
      c.settings.seasons = { south, off: seasonsOff };
      c.hats = Array.from({ length: 22 }, (_, i) => i + 1);
      c.garden = { 0: { planted: t - 3 * DAY, watered: t - 2 * DAY }, 1: { planted: t - 3_600_000 } };
      const pets = c.pets, rowan = pets[ROWAN];
      const wisp = JSON.parse(JSON.stringify(pets[HUSH]));
      Object.assign(wisp.pet, { id: WISP, name: 'Wisp', seed: 7303 });
      Object.assign(wisp.life, { place: 'coop', ranAwayAt: t - 3_600_000 });
      delete wisp.life.away;
      pets[WISP] = wisp;
      const reg = (shortId, name, speciesId, parents = []) => { c.registry[shortId] = { shortId, name, speciesId, parents }; return { shortId, name, speciesId }; };
      const gp = [reg('b0000001', 'Gust', 12), reg('b0000002', 'Rusty', 7), reg('b0000003', 'Bounce', 11), reg('b0000004', 'Blaze', 10)];
      const par = [reg('b0000005', 'Coil', 14, ['b0000001', 'b0000002']), reg('b0000006', 'Rivet', 18, ['b0000003', 'b0000004'])];
      const add = (id, name, speciesId, life = {}, pet = {}) => {
        const e = JSON.parse(JSON.stringify(rowan));
        e.pet = { ...e.pet, id, name, seed: 9000 + speciesId, genes: { ...e.pet.genes, speciesId, formId: 1, patternId: 1 }, lineage: [], ...pet };
        e.life = { ...e.life, place: 'coop', diary: [], ...life };
        delete e.life.hat;
        if (life.hat !== undefined) e.life.hat = life.hat;
        pets[id] = e;
        reg(id.slice(0, 8), name, speciesId, (pet.lineage ?? []).map((p) => p.shortId));
      };
      add(EMBER, 'Ember', 13, { hat: 9, place: 'meadow' }, { lineage: par, genes: { ...rowan.pet.genes, speciesId: 13, formId: 1, patternId: 2, size: 'chonky' } });
      add(WYRM, 'Wyrm', 14, { place: 'meadow' }, { stage: 'baby', coopAgeMs: 3_600_000, genes: { ...rowan.pet.genes, speciesId: 14, formId: 1, patternId: 0, size: 'small' } });
      add(PIP, 'Pip', 9, { hat: 6, wearing: 19, place: 'meadow' });
      add(GALE, 'Gale', 12, { league: { tier: 3, beaten: [0, 1, 3] }, spar: { w: 9, l: 3, ribbons: 4 } });
      for (const e of Object.values(pets)) {
        e.life.sleeping = false;
        for (const k of Object.keys(e.life.needs)) e.life.needs[k] = 80;
      }
      return save;
    };
    const asBackup = (save) => ({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 })) });

    /** A phone (360 x 740 at STILLS_DPR unless asked otherwise) on the save's clock, onboarded, with `save` restored. */
    const tourPhone = async (save, { width = 360, scale = dpr, contrast = false, reducedMotion = false } = {}) => {
      const context = await browser.newContext({
        viewport: { width, height: 740 }, deviceScaleFactor: scale, timezoneId: 'UTC',
        reducedMotion: reducedMotion ? 'reduce' : 'no-preference', ...(contrast ? { contrast: 'more' } : {}),
      });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error('tour page error:', e.message));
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
      await file.setInputFiles(asBackup(save));
      await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
      await page.getByText('Backup restored.').waitFor();
      return { context, page };
    };
    const HUSH_TOASTS = '.toast-stack { display: none !important; }';
    /** Shooters for a phone: `shot` saves the view (or `what`, or the whole page), `go` opens an address and settles. */
    const shooters = (page) => {
      const shot = async (name, what = page, fullPage = false) => {
        if (!tourWants(name)) return;
        const path = join(out, `${name}.png`);
        await what.screenshot(fullPage ? { path, fullPage } : { path });
        saved.push(path);
      };
      const go = async (hash, ready, { reload = false, toasts = false } = {}) => {
        await page.goto(`${base}/${hash}`);
        if (reload) await page.reload();
        if (!toasts) await page.addStyleTag({ content: HUSH_TOASTS });
        if (ready) await page.locator(ready).first().waitFor({ timeout: 15_000 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(1200);
      };
      const step = async (what, run) => {
        if (!tourWants(what)) return;
        try { await run(); } catch (e) {
          console.error(`${what} failed: ${e.message.split('\n')[0]}`);
          process.exitCode = 1;
          await page.screenshot({ path: join(out, `failed-${what}.png`) }).catch(() => {});
        }
      };
      const places = async (name) => {
        await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
        await page.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name, exact: true }).click();
        await page.waitForTimeout(1200);
      };
      const area = async (want) => {
        const canvas = page.locator('canvas.world-canvas');
        const now = await canvas.getAttribute('data-area');
        if (now === want) return;
        if (now !== 'yard') await places('Go to the Yard');
        if (want !== 'yard') await places(want === 'meadow' ? 'Go to the Meadow' : 'Go to the Orchard');
        await page.waitForFunction((a) => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === a, want);
        await page.waitForTimeout(1500);
      };
      const nice = async () => {
        const b = page.getByRole('button', { name: 'Nice!' });
        if (await b.isVisible().catch(() => false)) await b.click();
        await page.waitForTimeout(600);
      };
      return { shot, go, step, places, area, nice };
    };
    /** Starts a game's round (Start on its Ready card), lets it run `ms`, runs `during`, and shoots the view. */
    const playRound = async (page, shot, name, ms, during) => {
      await page.getByRole('button', { name: 'Start' }).click();
      await page.waitForTimeout(ms);
      if (during) await during();
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(name);
    };
    const GAMES = [
      ['snack-catch', 'Snack Catch', 3000], ['hop', 'Hop', 2000], ['dance', 'Dance Off', 3500], ['visitors', 'Visitors', 2500],
      ['copy', 'Copy Me', 300], ['bop', 'Burrow Bop', 2500], ['stack', 'Rock Stack', 700], ['match', 'Match', 400],
    ];
    const duringGame = (page, key) => async () => {
      if (key === 'stack') { await page.keyboard.press('Space'); await page.waitForTimeout(900); }
      if (key === 'copy') await page.locator('.copy-pad.lit').waitFor({ timeout: 8_000 }).catch(() => {});
      if (key === 'match') {
        const cards = page.getByRole('button', { name: /^Card \d+, / });
        await cards.nth(0).click();
        await cards.nth(5).click();
        await page.waitForTimeout(250);
      }
    };
    /** A game of `key` from Rowan's Play screen, a moment into its round. */
    const playGame = async (page, s, name, key) => {
      const [, game, ms] = GAMES.find(([k]) => k === key);
      await s.go(`#/play/${ROWAN}`, null, { reload: true });
      await page.getByRole('button', { name: `Play ${game}`, exact: true }).click();
      await playRound(page, s.shot, name, ms, duringGame(page, key));
    };

    // ---------- first launch ----------
    if (tourWants('tour-first')) {
      const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: dpr, timezoneId: 'UTC' });
      const page = await context.newPage();
      const { shot, step } = shooters(page);
      await page.clock.install({ time: Date.UTC(2026, 3, 10, 12) });
      await step('tour-first', async () => {
        await page.goto(`${base}/`);
        await page.getByLabel('Name your coop').waitFor();
        await page.waitForTimeout(800);
        await shot('tour-first-name');
        await page.getByLabel('Name your coop').fill('Stills barn');
        await page.getByRole('button', { name: 'Start' }).click();
        await page.getByText('Your first egg is getting cosy.').waitFor();
        await page.waitForTimeout(1200);
        await shot('tour-first-egg');
        await page.clock.fastForward('11:00');
        await page.getByText(/^Say hi to/).waitFor();
        await page.waitForTimeout(1200);
        await shot('tour-first-hatched');
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.locator('canvas.keeper-preview').waitFor();
        await page.waitForTimeout(1200);
        await shot('tour-first-keeper', page, true);
        await page.getByRole('button', { name: 'Done', exact: true }).click();
        await page.waitForTimeout(1500);
        await shot('tour-first-pet');
      });
      await context.close();
    }

    // ---------- the main tour ----------
    if (tourWants('tour-main') || tourWants('tour-world') || tourWants('tour-pet') || tourWants('tour-games') || tourWants('tour-spar') || tourWants('tour-night') || tourWants('tour-gift') || tourWants('tour-move') || tourWants('tour-app') || tourWants('tour-journal') || tourWants('tour-share')) {
      const { context, page } = await tourPhone(tourSave());
      const s = shooters(page);
      const { shot, go, step, places, area, nice } = s;
      // the world
      await step('tour-world', async () => {
        await go('#/', 'canvas.world-canvas', { toasts: true });
        await shot('tour-world-yard-toasts');
        await page.addStyleTag({ content: HUSH_TOASTS });
        await page.waitForTimeout(300);
        await shot('tour-world-yard');
        await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Pets', exact: true }).click();
        await page.waitForTimeout(1000);
        await shot('tour-world-pets');
        await page.locator('.pet-chip', { hasText: 'Gale' }).first().click();
        await page.waitForTimeout(1200);
        await shot('tour-world-pet-panel');
        await page.getByRole('button', { name: 'Close', exact: true }).first().click();
        await area('yard');
        await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
        await page.waitForTimeout(800);
        await shot('tour-world-places');
        await page.getByRole('button', { name: 'Close', exact: true }).first().click();
        for (const [place, name] of [['Nest', 'nest'], ['Noticeboard', 'noticeboard'], ['Garden', 'garden'], ['Pond', 'pond'], ['Bushes', 'bushes'], ['Cooking pot', 'pot'], ['Toy box', 'toybox']]) {
          await places(place);
          await shot(`tour-world-${name}`);
          await page.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {});
          await page.waitForTimeout(400);
        }
        await go('#/backpack', 'canvas.world-canvas');
        await shot('tour-world-backpack');
        await go('#/decorate', 'canvas.world-canvas');
        await shot('tour-world-decorate');
        await page.getByRole('button', { name: /^Yard 3: / }).first().click();
        await page.waitForTimeout(1200);
        await shot('tour-world-decor-picker');
        await go('#/festival', 'canvas.world-canvas');
        await shot('tour-world-festival');
        await page.locator('.world-panel').first().screenshot({ path: join(out, 'tour-world-festival-panel.png') }).then(() => saved.push(join(out, 'tour-world-festival-panel.png'))).catch(() => {});
        await page.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {});
        await area('yard');
        await shot('tour-world-yard-panels-closed');
        await area('meadow');
        await shot('tour-world-meadow');
        await places('Bushes');
        await shot('tour-world-meadow-bush');
        await page.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {});
        await area('orchard');
        await shot('tour-world-orchard');
        await places('Fruit trees');
        await shot('tour-world-orchard-tree');
        await page.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {});
        await area('yard');
      });
      // the pets
      await step('tour-pet', async () => {
        await go(`#/pet/${ROWAN}`, '.report-card, canvas.scene');
        await shot('tour-pet-report');
        await nice();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(800);
        await shot('tour-pet-rowan');
        await shot('tour-pet-rowan-full', page, true);
        await page.getByRole('button', { name: 'Change hat' }).click();
        await page.getByRole('group', { name: 'Choose a hat' }).scrollIntoViewIfNeeded();
        await page.waitForTimeout(1000);
        await shot('tour-pet-hats');
        await go(`#/pet/${PIP}`, 'canvas.scene');
        await shot('tour-pet-pip');
        const trinket = page.getByRole('button', { name: /^(Choose a trinket|Change)$/ });
        if (await trinket.count()) {
          await trinket.click();
          await page.getByRole('group', { name: 'Choose a trinket' }).scrollIntoViewIfNeeded();
          await page.waitForTimeout(800);
          await shot('tour-pet-trinkets');
        }
        await go(`#/pet/${WYRM}`, 'canvas.scene');
        await shot('tour-pet-baby');
        await go(`#/pet/${EMBER}`, 'canvas.scene');
        await shot('tour-pet-hybrid');
        await go(`#/pet/${TUMBLE}`, 'canvas.scene');
        await shot('tour-pet-away');
        await shot('tour-pet-away-full', page, true);
        await go(`#/pet/${WISP}`, 'canvas.scene');
        await shot('tour-pet-runaway');
        await go(`#/note/${WISP}`, 'canvas.note-icon');
        await shot('tour-pet-note', page, true);
        await go(`#/pet/${HUSH}/diary`, 'main');
        await shot('tour-pet-diary', page, true);
        await go(`#/pet/${HUSH}/postcard`, 'canvas', { reload: true });
        await page.waitForTimeout(800);
        await shot('tour-pet-postcard', page, true);
        await go(`#/quest/${ROWAN}`, 'canvas.place-icon');
        await shot('tour-pet-quest', page, true);
        await go(`#/combine/${ROWAN}`, 'main');
        await shot('tour-pet-combine', page, true);
        const partner = page.getByRole('list', { name: 'Partners' }).getByRole('button', { name: /^Gale/ });
        if (await partner.count()) {
          await partner.click();
          await page.waitForTimeout(1200);
          await shot('tour-pet-combine-picked', page, true);
        }
      });
      await step('tour-share', async () => {
        await go(`#/share/${HUSH}`, 'main');
        await shot('tour-share', page, true);
        await go('#/adopt', 'main');
        await shot('tour-share-adopt', page, true);
        await go(`#/adopt/${fixtureCode('sharecodes.v1.json', 'copy')}`, 'main');
        await shot('tour-share-adopt-copy', page, true);
        await go(`#/adopt/${fixtureCode('sharecodes.v1.json', 'egg')}`, 'main');
        await shot('tour-share-adopt-egg', page, true);
      });
      await step('tour-journal', async () => {
        for (const tab of ['', '/recipes', '/trinkets', '/family', '/titles']) {
          await go(`#/journal${tab}`, 'main');
          await page.waitForTimeout(600);
          await shot(`tour-journal${tab.replace('/', '-') || '-species'}`, page, true);
        }
        await go(`#/journal/family/${EMBER.slice(0, 8)}`, 'main');
        await page.waitForTimeout(600);
        await shot('tour-journal-tree', page, true);
      });
      await step('tour-games', async () => {
        await go(`#/play/${ROWAN}`, 'main');
        await shot('tour-games-play', page, true);
        for (const [key] of GAMES) await playGame(page, s, `tour-games-${key}`, key);
        for (const [key, ms] of [['berry-patch', 3000], ['pond', 1500], ['forage', 2500]]) {
          await go(`#/kitchen/${key}`, null, { reload: true });
          await shot(`tour-games-${key}-ready`);
          await playRound(page, shot, `tour-games-${key}`, ms);
        }
        await go('#/kitchen/cook/1', null, { reload: true });
        await shot('tour-games-stir-ready');
        await playRound(page, shot, 'tour-games-stir', 1800);
      });
      await step('tour-spar', async () => {
        await go(`#/spar/pet/${GALE}`, 'main');
        await shot('tour-spar-modes', page, true);
        await page.getByRole('button', { name: /^League/ }).click();
        await page.waitForTimeout(800);
        await shot('tour-spar-league', page, true);
        await page.getByRole('button', { name: /^Sparring partner/ }).click();
        await page.waitForTimeout(500);
        await page.getByRole('button', { name: 'Start fight' }).click();
        await page.getByRole('heading', { name: 'Round 1 of 3' }).waitFor();
        await page.waitForTimeout(800);
        await shot('tour-spar-live-pick');
        await page.getByRole('button', { name: 'Pounce', exact: true }).click();
        await page.waitForTimeout(900);
        await shot('tour-spar-live-fight');
        for (let i = 0; i < 12; i++) {
          if (await page.getByRole('heading', { name: / wins!$/ }).isVisible().catch(() => false)) break;
          const skip = page.getByRole('button', { name: 'Skip' });
          if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {});
          for (const move of ['Guard', 'Trick']) {
            const b = page.getByRole('button', { name: move, exact: true });
            if (await b.isEnabled().catch(() => false)) { await b.click().catch(() => {}); break; }
          }
          await page.waitForTimeout(400);
        }
        await page.waitForTimeout(800);
        await shot('tour-spar-result', page, true);
        // a practice spar between two of the coop's pets, played out on the fight canvas
        await go(`#/spar/pet/${ROWAN}`, 'main');
        await page.getByRole('button', { name: /^Practice/ }).click();
        await page.waitForTimeout(600);
        await page.getByRole('button', { name: /^Gale/ }).click().catch(() => {});
        await page.waitForTimeout(500);
        await shot('tour-spar-practice', page, true);
        const start = page.getByRole('button', { name: 'Start spar' });
        if (await start.isEnabled().catch(() => false)) {
          await start.click();
          await page.waitForTimeout(1500);
          await shot('tour-spar-fight');
          await page.waitForTimeout(2500);
          await shot('tour-spar-fight-later');
        }
        await go(`#/spar/${JSON.parse(readFileSync('tests/fixtures/spar.m5.json', 'utf8'))[0].codes[0]}`, 'main');
        await shot('tour-spar-code', page, true);
      });
      await step('tour-night', async () => {
        await go('#/gamenight', 'main');
        await shot('tour-night', page, true);
        await go('#/gamenight/join', 'main');
        await page.getByRole('region', { name: 'Pick a pet' }).getByRole('button', { name: /Rowan/ }).click();
        await page.waitForTimeout(1200);
        await shot('tour-night-join', page, true);
        await go('#/gamenight/host', 'main');
        await shot('tour-night-host', page, true);
        await page.getByLabel('Paste link').fill(`${base}/#/join/${fixtureCode('sharecodes.m12.json', 'entry')}`);
        await page.getByRole('button', { name: 'Add from link' }).click();
        const mine = page.getByRole('region', { name: 'Add one of mine' });
        for (const name of ['Rowan', 'Gale']) {
          await mine.getByRole('button', { name: new RegExp(name) }).click();
          await page.waitForTimeout(200);
        }
        await page.waitForTimeout(800);
        await shot('tour-night-bracket', page, true);
        await page.getByRole('button', { name: 'Start' }).click();
        await page.waitForTimeout(1000);
        await shot('tour-night-round', page, true);
        await page.getByRole('group', { name: 'Your move' }).getByRole('button', { name: 'Pounce' }).click();
        await page.getByRole('button', { name: 'Done', exact: true }).click();
        await page.waitForTimeout(600);
        await shot('tour-night-pass', page, true);
        await page.getByRole('button', { name: /^I'm .+'s player$/ }).click();
        await page.getByRole('group', { name: 'Your move' }).getByRole('button', { name: 'Guard' }).click();
        await page.getByRole('button', { name: 'Done', exact: true }).click();
        await page.waitForTimeout(1500);
        await shot('tour-night-fight');
        await go('#/gamenight/trophy', 'main');
        await shot('tour-night-trophy', page, true);
        await go(`#/join/${fixtureCode('sharecodes.m12.json', 'entry')}`, 'main');
        await shot('tour-night-join-code', page, true);
        await go(`#/trophy/${fixtureCode('sharecodes.m12.json', 'trophy')}`, 'main');
        await shot('tour-night-trophy-code', page, true);
        for (const game of ['match', 'copy', 'bop']) {
          await go(`#/gamenight/play/${game}`, 'main', { reload: true });
          await shot(`tour-night-duo-${game}-pick`, page, true);
          for (let n = 0; n < 2; n++) {
            await page.locator('button.duo-pick').first().click();
            await page.waitForTimeout(300);
          }
          await page.getByRole('button', { name: 'Start' }).click();
          await page.waitForTimeout(game === 'bop' ? 2500 : game === 'copy' ? 1200 : 400);
          if (game === 'match') {
            const cards = page.getByRole('group', { name: 'Cards' }).getByRole('button', { name: /^Card \d+, / });
            await cards.nth(2).click();
            await cards.nth(7).click();
            await page.waitForTimeout(250);
          }
          await shot(`tour-night-duo-${game}`, page, true);
        }
      });
      await step('tour-gift', async () => {
        await go('#/gift', 'main');
        await shot('tour-gift', page, true);
        await page.getByLabel('Glowberry', { exact: true }).check();
        await page.getByRole('button', { name: 'More Glowberry' }).click();
        await page.waitForTimeout(400);
        await shot('tour-gift-picked', page, true);
        await page.getByRole('button', { name: 'Make gift code' }).click();
        await page.waitForTimeout(1000);
        await shot('tour-gift-made', page, true);
        await go(`#/gift/thanks/${tourSave().coop.reports[0].id}`, 'main');
        await shot('tour-gift-thanks', page, true);
        await go(`#/gift/${fixtureCode('sharecodes.m14.json', 'gift')}`, 'main');
        await shot('tour-gift-code', page, true);
        await go(`#/team/${fixtureCode('sharecodes.m14.json', 'team')}`, 'main');
        await shot('tour-gift-team', page, true);
      });
      await step('tour-move', async () => {
        await go('#/settings', 'main');
        await shot('tour-app-settings', page, true);
        await page.getByRole('button', { name: 'Move to a new phone' }).click();
        await page.locator('canvas.qr').waitFor();
        await page.waitForTimeout(800);
        await shot('tour-move-send', page, true);
        await go('#/move/receive', 'main');
        await shot('tour-move-receive', page, true);
      });
      await step('tour-app', async () => {
        // the update prompt, its other-tab banner, the rescue banner, a crash and the newer-save screen: the app's own
        // modules, set as each case sets them (the dev server serves each module once, so these are the app's)
        await go('#/settings', 'main');
        await page.evaluate(async () => { (await import('/src/platform/sw.ts')).updateReady.value = true; });
        await page.waitForTimeout(500);
        await shot('tour-app-update');
        await go('#/', 'canvas.world-canvas');
        await page.evaluate(async () => { (await import('/src/platform/sw.ts')).updateReady.value = true; });
        await page.waitForTimeout(800);
        await shot('tour-app-update-world');
        await page.evaluate(async () => { const m = await import('/src/platform/sw.ts'); m.updateReady.value = false; m.updatedElsewhere.value = true; });
        await page.waitForTimeout(800);
        await shot('tour-app-outdated');
        await page.reload();
        await page.addStyleTag({ content: HUSH_TOASTS });
        await page.waitForTimeout(1200);
        await page.evaluate(async () => { (await import('/src/ui/state.ts')).storage.value = 'corrupt'; });
        await go('#/settings', 'main');
        await page.evaluate(async () => { (await import('/src/ui/state.ts')).storage.value = 'corrupt'; });
        await page.waitForTimeout(600);
        await shot('tour-app-rescue', page, true);
        await page.evaluate(async () => { (await import('/src/ui/state.ts')).storage.value = 'newer'; });
        await page.waitForTimeout(600);
        await shot('tour-app-newer');
        await page.reload();
        await page.waitForTimeout(1500);
        await go(`#/pet/${HUSH}`, 'canvas.scene');
        await page.evaluate(async () => { const st = await import('/src/ui/state.ts'); st.coop.value = { ...st.coop.peek(), pets: null }; });
        await page.waitForTimeout(800);
        await shot('tour-app-crash');
      });
      await context.close();
    }

    // ---------- the sitter ----------
    if (tourWants('tour-sitter')) {
      const { context, page } = await tourPhone(tourSave({ sitter: true }));
      const { shot, go, step } = shooters(page);
      await step('tour-sitter', async () => {
        await go('#/', 'canvas.scene');
        await shot('tour-sitter');
        await shot('tour-sitter-full', page, true);
      });
      await context.close();
    }

    // ---------- the four seasons, seasons off ----------
    const seasonal = [
      ['spring', { shiftDays: 0 }], ['autumn', { shiftDays: 0, south: true }], ['summer', { shiftDays: 92 }],
      ['winter', { shiftDays: 92, south: true }], ['off', { shiftDays: 0, seasonsOff: true }],
    ];
    for (const [key, opts] of seasonal) {
      if (!tourWants(`tour-season-${key}`)) continue;
      const { context, page } = await tourPhone(tourSave(opts));
      const { shot, go, step, area, nice } = shooters(page);
      await step(`tour-season-${key}`, async () => {
        await go('#/', 'canvas.world-canvas');
        await shot(`tour-season-${key}-yard`);
        await area('meadow');
        await shot(`tour-season-${key}-meadow`);
        await area('orchard');
        await shot(`tour-season-${key}-orchard`);
        await go(`#/pet/${ROWAN}`, '.report-card, canvas.scene');
        await nice();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(800);
        await shot(`tour-season-${key}-pet`);
      });
      await context.close();
    }

    // ---------- high contrast, Big text at 320 px, reduced motion, DPR 3 ----------
    const variants = [
      ['contrast', { comfort: { contrast: true } }, { contrast: true }],
      ['big320', { comfort: { big: true } }, { width: 320 }],
      ['reduced', {}, { reducedMotion: true }],
      ['dpr3', {}, { scale: 3 }],
    ];
    for (const [key, saveOpts, phoneOpts] of variants) {
      if (!tourWants(`tour-${key}`)) continue;
      const { context, page } = await tourPhone(tourSave(saveOpts), phoneOpts);
      const s = shooters(page);
      const { shot, go, step, nice } = s;
      await step(`tour-${key}`, async () => {
        await go('#/', 'canvas.world-canvas');
        await shot(`tour-${key}-yard`);
        if (key === 'big320' || key === 'contrast') {
          await go('#/backpack', 'canvas.world-canvas');
          await shot(`tour-${key}-backpack`);
        }
        await go(`#/pet/${ROWAN}`, '.report-card, canvas.scene');
        await nice();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(800);
        await shot(`tour-${key}-pet`);
        if (key !== 'reduced' && key !== 'dpr3') {
          await shot(`tour-${key}-pet-full`, page, true);
          for (const [hash, name] of [['#/journal', 'journal'], ['#/journal/titles', 'titles'], ['#/settings', 'settings'], [`#/play/${ROWAN}`, 'play'], [`#/spar/pet/${GALE}`, 'spar'], [`#/quest/${ROWAN}`, 'quest'], ['#/gamenight', 'gamenight']]) {
            await go(hash, 'main');
            await shot(`tour-${key}-${name}`, page, true);
          }
        }
        await playGame(page, s, `tour-${key}-hop`, 'hop');
        if (key === 'reduced') {
          await go(`#/pet/${PIP}`, 'canvas.scene');
          await shot('tour-reduced-pip-a');
          await page.waitForTimeout(1500);
          await shot('tour-reduced-pip-b');
        }
      });
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(saved.join('\n'));
