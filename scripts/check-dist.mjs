// Fails the build if anything in dist/ refers to an origin other than our own (offline and no-tracker rules).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// bit.ly/wb-precache is an inert docs link inside a workbox error message, never fetched.
const ALLOWED = /^https?:\/\/(crittercoop\.com|www\.w3\.org|bit\.ly\/wb-precache)(\/|$)/;
const TEXT = /\.(js|css|html|webmanifest|svg|json)$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (TEXT.test(name)) yield p;
  }
}

const bad = [];
for (const file of walk('dist')) {
  for (const url of readFileSync(file, 'utf8').match(/https?:\/\/[^\s"'`)<>\\]+/g) ?? []) {
    if (!ALLOWED.test(url)) bad.push(`${file}: ${url}`);
  }
}
if (bad.length) {
  console.error(`External origins found in dist/:\n${bad.join('\n')}`);
  process.exit(1);
}
console.log('dist/ has no external origins.');
