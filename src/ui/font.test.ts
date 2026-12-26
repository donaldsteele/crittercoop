// @vitest-environment node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Blob as FontBlob, Face } from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';

// The game's font (since soft art phase 3): Fredoka, bundled as two subset .woff2 files made by scripts/build-font.mjs.

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FONTS = join(ROOT, 'src/assets/fonts');

interface FontScript {
  FAMILY: string;
  WEIGHTS: readonly number[];
  gameFiles(): string[];
  textIn(file: string, source: string): string;
  gameChars(): string[];
  parseCharset(text: string): Set<string>;
}

const script = (): Promise<FontScript> =>
  import(/* @vite-ignore */ new URL('../../scripts/build-font.mjs', import.meta.url).href) as Promise<FontScript>;

const theme = (): string => readFileSync(join(ROOT, 'src/ui/theme.css'), 'utf8');
const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const named = (chars: Iterable<string>): string[] =>
  [...chars].map((c) => c.codePointAt(0)!).sort((a, b) => a - b).map((n) => `U+${n.toString(16).toUpperCase().padStart(4, '0')} ${String.fromCodePoint(n)}`);

// fontverter's own typings declare no module, so it is required.
const { convert } = createRequire(import.meta.url)('fontverter') as { convert(font: Buffer, to: 'truetype'): Promise<Buffer> };

/** The characters a font file maps to glyphs (its cmap), read with HarfBuzz. */
async function mapped(file: string): Promise<Set<string>> {
  const sfnt = await convert(readFileSync(file), 'truetype');
  return new Set(Array.from(new Face(new FontBlob(sfnt), 0).collectUnicodes(), (n) => String.fromCodePoint(n)));
}

describe('the game text collector (scripts/build-font.mjs)', () => {
  it('reads string literals, template text and JSX text, and skips comments', async () => {
    const { textIn } = await script();
    const text = textIn('x.tsx', "// ü\nconst a = 'é'; /* ß */ const b = <p title=\"ø\">ñ {`ç${a}å`}</p>;");
    for (const c of ['é', 'ø', 'ñ', 'ç', 'å']) expect(text, c).toContain(c);
    for (const c of ['ü', 'ß']) expect(text, c).not.toContain(c);
  });

  it("reads the game's data and UI, and no test, test helper or dev-only file", async () => {
    const { gameFiles } = await script();
    const files = gameFiles().map((f) => relative(ROOT, f).split('\\').join('/'));
    expect(files).toContain('src/data/stories.ts');
    expect(files).toContain('src/ui/screens/PetScreen.tsx');
    expect(files.filter((f) => /\.test\.tsx?$/.test(f) || f.startsWith('src/test/') || f.startsWith('src/ui/dev/'))).toEqual([]);
  });
});

describe('the game font', () => {
  // Changed (soft art phase 3, task 6 fix): this pinned Latin-1's letters and punctuation (U+00A1-00FF) in the subset too,
  // so that a caption a player types with é or ñ stayed in the game's font. They came back out to pay for the app icons'
  // bytes; such a letter shows in the fallback font, as any other the game's text does not use.
  it("charset.txt lists Basic Latin and every character the game's own text uses, and nothing else", async () => {
    const { gameChars, parseCharset } = await script();
    const listed = parseCharset(readFileSync(join(FONTS, 'charset.txt'), 'utf8'));
    const used = gameChars();
    expect(used.length).toBeGreaterThan(60);
    const wanted = new Set([...range(0x20, 0x7e), ...used]);
    expect(named([...wanted].filter((c) => !listed.has(c))), 'missing').toEqual([]);
    expect(named([...listed].filter((c) => !wanted.has(c))), 'not needed').toEqual([]);
  });

  it("each font file maps exactly charset.txt's characters, less the ones it says are not in Fredoka", async () => {
    const { WEIGHTS, parseCharset } = await script();
    const text = readFileSync(join(FONTS, 'charset.txt'), 'utf8');
    const listed = parseCharset(text);
    const line = /^# Not in Fredoka, so shown in the fallback font: (.*)\.$/m.exec(text)?.[1];
    expect(line).toBeDefined();
    const lacking = new Set([...line!.matchAll(/U\+([0-9A-F]{4,6})/g)].map((m) => String.fromCodePoint(Number.parseInt(m[1]!, 16))));
    expect(named([...lacking].filter((c) => !listed.has(c)))).toEqual([]);
    const expected = named([...listed].filter((c) => !lacking.has(c)));
    for (const w of WEIGHTS) expect(named(await mapped(join(FONTS, `fredoka-${w}.woff2`))), `fredoka-${w}.woff2`).toEqual(expected);
  });

  it('theme.css names Fredoka first, then the rounded fallbacks, and declares one blocking .woff2 face per weight', async () => {
    const { FAMILY, WEIGHTS } = await script();
    expect(FAMILY).toBe('Fredoka');
    const css = theme();
    const root = /:root\s*\{([^}]*)\}/.exec(css)![1]!;
    const family = /font-family:\s*([^;]+);/.exec(root)![1]!.split(',').map((f) => f.trim().replace(/^['"]|['"]$/g, ''));
    expect(family).toEqual([FAMILY, 'ui-rounded', 'system-ui', 'sans-serif']);
    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]!);
    expect(faces.map((f) => /font-weight:\s*(\d+)/.exec(f)?.[1])).toEqual(WEIGHTS.map(String));
    for (const face of faces) {
      expect(face).toMatch(new RegExp(`font-family:\\s*['"]${FAMILY}['"]`));
      expect(face).toMatch(/font-display:\s*block/);
      const url = /src:\s*url\(['"]?([^'")]+)['"]?\)\s*format\(['"]woff2['"]\)\s*;/.exec(face)?.[1];
      expect(url, face).toBeDefined();
      expect(existsSync(join(ROOT, 'src/ui', url!)), url).toBe(true);
    }
  });

  it('the two font files are .woff2 and together under 60 KB', async () => {
    const { WEIGHTS } = await script();
    let bytes = 0;
    for (const w of WEIGHTS) {
      const data = readFileSync(join(FONTS, `fredoka-${w}.woff2`));
      expect(data.subarray(0, 4).toString('latin1')).toBe('wOF2');
      bytes += data.length;
    }
    expect(bytes).toBeLessThan(60_000);
  });

  it('the licence ships with the font: beside the font files in src/, and in the built app beside theirs', () => {
    const licence = readFileSync(join(FONTS, 'OFL.txt'));
    expect(licence.toString('utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(licence.toString('utf8')).toContain('Copyright 2016 The Fredoka Project Authors');
    // public/ is copied into dist/ as it is, so this lands in dist/assets/, where the build puts the font files.
    expect(readFileSync(join(ROOT, 'public/assets/fredoka-OFL.txt'))).toEqual(licence);
  });

  it('the old pixel font is named nowhere in src/ and is not a dependency', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
    const self = fileURLToPath(import.meta.url);
    const old = /pixelify/i;
    const naming = walk(join(ROOT, 'src'))
      .filter((f) => f !== self && /\.(ts|tsx|css|html|json|txt)$/.test(f))
      .filter((f) => old.test(readFileSync(f, 'utf8')))
      .map((f) => relative(ROOT, f));
    expect(naming).toEqual([]);
    expect(readFileSync(join(ROOT, 'package.json'), 'utf8')).not.toMatch(old);
  });
});
