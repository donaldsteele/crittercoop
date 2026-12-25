import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/theme.css', 'utf8');

function block(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`no block ${selector}`);
  return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
}

/** Custom properties declared in a block, with var(--x) resolved one level against :root. */
function vars(b: string, rootVars: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of b.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  for (const k of Object.keys(out)) {
    const v = /^var\((--[\w-]+)\)$/.exec(out[k]!);
    if (v) out[k] = out[v[1]!] ?? rootVars[v[1]!] ?? out[k]!;
  }
  return out;
}

function relLum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [relLum(a), relLum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const root = vars(block(':root'));
const hc = { ...root, ...vars(block('html.high-contrast'), root) };
const resolve = (v: string): string => {
  const m = /^var\((--[\w-]+)\)$/.exec(v.trim());
  return m ? hc[m[1]!]! : v.trim();
};

describe('theme.css', () => {
  it('every font-size in theme.css is scaled by var(--text-scale); none is a bare px value', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1]!.trim());
    expect(sizes.length).toBeGreaterThan(50);
    for (const s of sizes) expect(s).toMatch(/^calc\(\d+(\.\d+)?px \* var\(--text-scale\)\)$/);
  });

  it('the world\'s DOM layers (its top with banners and news, bar, panels, status line) sit above the yard canvas', () => {
    const rule = /\.world-top, \.world-bar\.navbar, \.world-panel, \.world-status \{([^}]*)\}/.exec(css);
    expect(rule?.[1]).toMatch(/position: absolute;/);
    expect(rule?.[1]).toMatch(/z-index: 1;/);
    expect(css).not.toMatch(/\.world-canvas \{[^}]*z-index/);
  });

  it('world panels stop at 42dvh (48dvh with Big text), so the yard keeps room above them', () => {
    expect(/\n\.world-panel \{[^}]*max-height: 42dvh;/.test(css)).toBe(true);
    expect(/html\.big-text \.world-panel \{[^}]*max-height: 48dvh;/.test(css)).toBe(true);
    expect(css).not.toMatch(/world-panel \{[^}]*max-height: (55|60)dvh/);
  });

  it('the world bar\'s labels never wrap: label-wide columns, nowrap, also with Big text', () => {
    const bar = /\n\.world-bar\.navbar \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(bar).toMatch(/grid-template-columns: repeat\(4, auto\);/);
    expect(bar).toMatch(/justify-content: space-between;/);
    const btn = /\n\.world-bar \.pixel-btn \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(btn).toMatch(/white-space: nowrap;/);
    expect(btn).not.toMatch(/overflow-wrap: anywhere/);
    expect(/html\.big-text \.world-bar\.navbar \{[^}]*repeat\(4, auto\)/.test(css)).toBe(true);
  });

  it('news strip items are 44 px tap targets; the status line moves up with a panel open; App banners lay out unwrapped', () => {
    expect(/\.news-text a, \.news-open \{[^}]*min-height: 44px;/.test(css)).toBe(true);
    expect(/\.world \.world-status\.at-top \{[^}]*bottom: auto;[^}]*z-index: 2;/.test(css)).toBe(true);
    expect(/\.app-banners \{ display: contents; \}/.test(css)).toBe(true);
  });

  it('html.big-text sets --text-scale to 1.25 and :root to 1', () => {
    expect(root['--text-scale']).toBe('1');
    expect(vars(block('html.big-text'))['--text-scale']).toBe('1.25');
  });

  it('Big text never makes the bottom nav text smaller than normal (18px)', () => {
    const m = /html\.big-text \.navbar a \{[^}]*font-size:\s*calc\(([\d.]+)px \* var\(--text-scale\)\)/.exec(css);
    expect(m).not.toBeNull();
    const scale = Number(vars(block('html.big-text'))['--text-scale']);
    expect(Number(m![1]) * scale).toBeGreaterThanOrEqual(18 - 1e-9);
  });

  it('high contrast: disabled spar controls drop their opacity so they stay readable', () => {
    for (const sel of ['.opponent:disabled', '.spar-mode:disabled', '.live-spar .plan-slot:disabled']) {
      expect(css, sel).toContain(`html.high-contrast ${sel}`);
    }
    expect(block('html.high-contrast .pixel-btn:disabled,\nhtml.high-contrast .opponent:disabled,\nhtml.high-contrast .spar-mode:disabled,\nhtml.high-contrast .live-spar .plan-slot:disabled,\nhtml.high-contrast .pixel-btn.is-disabled')).toContain('opacity: 1');
  });

  it('high contrast: ink on panel, bg, sand and frost, and every badge text/background pair it defines, pass 4.5:1', () => {
    for (const bg of ['--panel', '--bg', '--sand', '--frost']) {
      expect(contrast(hc['--ink']!, hc[bg]!)).toBeGreaterThanOrEqual(4.5);
    }
    const pairs: string[] = [];
    for (const m of css.matchAll(/(html\.high-contrast[^{]*)\{([^}]*)\}/g)) {
      const color = /(?:^|;|\s)color:\s*([^;]+)/.exec(m[2]!);
      const bg = /background:\s*([^;]+)/.exec(m[2]!);
      if (!color || !bg) continue;
      pairs.push(m[1]!.trim());
      expect(contrast(resolve(color[1]!), resolve(bg[1]!)), m[1]).toBeGreaterThanOrEqual(4.5);
    }
    expect(pairs.length).toBeGreaterThan(1);
  });

  it('high contrast: the dimmed text classes (.hint, .sub, .looks, .rows dt, .plan-round, .bracket-coop, .spar-round) get opacity 1', () => {
    const rule = /html\.high-contrast \.hint[^{]*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    const selector = /(html\.high-contrast \.hint[^{]*)\{/.exec(css)![1];
    for (const c of ['.hint', '.sub', '.looks', '.rows dt', '.plan-round', '.bracket-coop', '.spar-round']) {
      expect(selector).toContain(`html.high-contrast ${c}`);
    }
    expect(rule![1]).toMatch(/opacity:\s*1\b/);
  });
});
