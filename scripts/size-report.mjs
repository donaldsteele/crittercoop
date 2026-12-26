// Offline download size: every file under dist/ the service worker precaches (vite.config.ts globPatterns).
// Run after `npm run build`. Prints JSON { bytes, gzipBytes, files }.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
// The extensions vite.config.ts's globPatterns precaches, read from it so the two cannot drift apart.
const glob = /globPatterns:\s*\[\s*'\*\*\/\*\.\{([\w,]+)\}'\s*\]/.exec(readFileSync('vite.config.ts', 'utf8'));
if (!glob) throw new Error("size-report: no globPatterns: ['**/*.{…}'] in vite.config.ts");
const matches = new RegExp(`\\.(${glob[1].split(',').join('|')})$`);
let bytes = 0;
let gzipBytes = 0;
let files = 0;
for (const f of walk('dist').filter((f) => matches.test(f))) {
  const data = readFileSync(f);
  bytes += data.length;
  gzipBytes += gzipSync(data).length;
  files++;
}
console.log(JSON.stringify({ bytes, gzipBytes, files }));
