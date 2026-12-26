// The game's font: Fredoka (SIL Open Font License 1.1, from @fontsource/fredoka) at weights 400 and 700, subset to
// Basic Latin (U+0020-007E) and every other character the game's own text uses: the string literals, template text and
// JSX text of src/ (tests, test helpers and the dev-only gallery left out). Any other character (a letter with an accent
// the game's text does not use, say, in a caption a player types) shows in the fallback font. (Latin-1's letters and
// punctuation, U+00A1-00FF, were kept too for a while; at about 8 KB they went to pay for the app icons.)
// `npm run font` writes src/assets/fonts/: fredoka-<weight>.woff2, charset.txt (the characters kept, one per line)
// and OFL.txt (the font's licence), and a copy of the licence to public/assets/fredoka-OFL.txt, which the build copies
// into dist/assets/ beside the font files. Those files are committed and a build never runs this; src/ui/font.test.ts
// fails when the game's text gains a character that charset.txt lacks, and then this is run again. It needs no network.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Visitor, parseSync } from 'vite';

export const FAMILY = 'Fredoka';
export const WEIGHTS = [400, 700];

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'src/assets/fonts');
const SERVED_LICENCE = join(ROOT, 'public/assets/fredoka-OFL.txt');
const require = createRequire(import.meta.url);
/** The copyright, the family and style names, the version, the PostScript name, and the licence and its URL. */
const NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14];

/** The source files whose text the game shows: src/**.ts(x), without tests, test helpers and the dev-only gallery. */
export function gameFiles() {
  const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
  return walk(join(ROOT, 'src'))
    .filter((f) => {
      const rel = relative(ROOT, f).split('\\').join('/');
      return /\.tsx?$/.test(rel) && !/\.test\.tsx?$/.test(rel) && !rel.startsWith('src/test/') && !rel.startsWith('src/ui/dev/');
    })
    .sort();
}

/** The text of one source file a player can see: its string literals, template text and JSX text (not its comments). */
export function textIn(file, source) {
  const { program, errors } = parseSync(file, source, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' });
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const parts = [];
  new Visitor({
    Literal(n) { if (typeof n.value === 'string') parts.push(n.value); },
    TemplateElement(n) { parts.push(n.value.cooked ?? n.value.raw); },
    JSXText(n) { parts.push(n.value); },
  }).visit(program);
  return parts.join('\n');
}

/** Every printable character in the game's own text, in code point order. */
export function gameChars() {
  const chars = new Set();
  for (const f of gameFiles()) for (const c of textIn(f, readFileSync(f, 'utf8'))) if (!/\p{Cc}/u.test(c)) chars.add(c);
  return byCodePoint([...chars]);
}

/** The characters the font keeps: Basic Latin and every other one the game uses. */
export function subsetChars() {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
  return byCodePoint([...new Set([...range(0x20, 0x7e), ...gameChars()])]);
}

const byCodePoint = (chars) => chars.sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
const codePoint = (c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/** charset.txt's characters (its `U+XXXX` lines; the rest are comments). */
export function parseCharset(text) {
  const out = new Set();
  for (const m of text.matchAll(/^U\+([0-9A-F]{4,6})\b/gm)) out.add(String.fromCodePoint(parseInt(m[1], 16)));
  return out;
}

/** The characters a font file (.woff2 or .ttf) maps to glyphs: its cmap, read with HarfBuzz. */
async function mappedBy(font) {
  const { convert } = require('fontverter');
  const { Blob, Face } = await import('harfbuzzjs');
  const codePoints = new Face(new Blob(await convert(font, 'truetype')), 0).collectUnicodes();
  return new Set(Array.from(codePoints, (n) => String.fromCodePoint(n)));
}

async function build() {
  const { default: subsetFont } = await import('subset-font');
  const chars = subsetChars();
  const sources = WEIGHTS.map((weight) => readFileSync(require.resolve(`@fontsource/fredoka/files/fredoka-latin-${weight}-normal.woff2`)));
  // What the package's files really have (their CSS's unicode-range claims all of Latin-1, but there is no soft hyphen;
  // and the game's text uses arrows and ∞, which Fredoka lacks).
  const lacking = [];
  for (const source of sources) {
    // one at a time: read together, before the wasm had started, the first came back empty
    const has = await mappedBy(source);
    lacking.push(chars.filter((c) => !has.has(c)));
  }
  const missing = lacking[0];
  if (lacking.some((l) => l.join('') !== missing.join(''))) throw new Error(`The weights lack different characters: ${lacking.map((l) => l.join('')).join(' / ')}`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, 'charset.txt'),
    [
      `# The characters in ${FAMILY} as the game ships it (fredoka-<weight>.woff2): Basic Latin and every other character`,
      '# in the game\'s own text. Written by scripts/build-font.mjs (`npm run font`); do not edit by hand.',
      `# Not in ${FAMILY}, so shown in the fallback font: ${missing.map(codePoint).join(' ') || 'none'}.`,
      ...chars.map((c) => `${codePoint(c)} ${c === ' ' ? 'space' : /\p{Cf}/u.test(c) ? 'format' : c}`),
      '',
    ].join('\n'),
  );
  for (const [i, weight] of WEIGHTS.entries()) {
    const font = await subsetFont(sources[i], chars.join(''), { targetFormat: 'woff2', preserveNameIds: NAME_IDS });
    writeFileSync(join(OUT, `fredoka-${weight}.woff2`), font);
    console.log(`fredoka-${weight}.woff2: ${font.length} bytes (from ${sources[i].length})`);
  }
  copyFileSync(require.resolve('@fontsource/fredoka/LICENSE'), join(OUT, 'OFL.txt'));
  mkdirSync(join(SERVED_LICENCE, '..'), { recursive: true });
  copyFileSync(join(OUT, 'OFL.txt'), SERVED_LICENCE);
  console.log(`${chars.length} characters; not in ${FAMILY}: ${missing.map(codePoint).join(' ') || 'none'}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await build();
