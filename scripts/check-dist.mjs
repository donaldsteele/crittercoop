// Fails the build if anything in dist/ refers to an origin other than our own (offline and no-tracker rules), or if
// the pixel art's files are back: a sprites/ folder or a Pixelify Sans font file (soft art drew them all in code).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// bit.ly/wb-precache is an inert docs link inside a workbox error message, never fetched.
const ALLOWED = /^https?:\/\/(crittercoop\.com|www\.w3\.org|bit\.ly\/wb-precache)(\/|$)/;
const TEXT = /\.(js|css|html|webmanifest|svg|json)$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const old = [];
if (existsSync(join('dist', 'sprites'))) old.push('dist/sprites/');
for (const file of walk('dist')) if (/pixelify/i.test(file)) old.push(file);
if (old.length) {
  console.error(`The pixel art's files are in dist/:\n${old.join('\n')}`);
  process.exit(1);
}

const bad = [];
for (const file of [...walk('dist')].filter((f) => TEXT.test(f))) {
  for (const url of readFileSync(file, 'utf8').match(/https?:\/\/[^\s"'`)<>\\]+/g) ?? []) {
    if (!ALLOWED.test(url)) bad.push(`${file}: ${url}`);
  }
}
if (bad.length) {
  console.error(`External origins found in dist/:\n${bad.join('\n')}`);
  process.exit(1);
}
console.log('dist/ has no external origins, and no sprites/ folder or pixel font.');
