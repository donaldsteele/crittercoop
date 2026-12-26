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

  it("with Big text the Journal's species tiles are three to a row, so a name like Puddleguin fits whole on a 320 px phone", () => {
    // four to a row leave a name 63.5 px at 320 px; Puddleguin, the widest, is 76 px in Fredoka 700 at 15 px
    expect(declOf('.journal-grid', 'grid-template-columns')).toBe('repeat(4, minmax(0, 1fr))');
    expect(declOf('html.big-text .journal-grid', 'grid-template-columns')).toBe('repeat(3, minmax(0, 1fr))');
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

/** The CSS without its comments, as its innermost rules: a rule inside @media keeps only its own selector. */
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  sel: m[1]!.trim().replace(/\s+/g, ' '),
  body: m[2]!,
}));
const ruleOf = (sel: string): string => {
  const r = rules.find((x) => x.sel === sel);
  if (!r) throw new Error(`no rule ${sel}`);
  return r.body;
};
/** The last value a property is given by a rule whose selector list names `sel` (alone or among others), or ''. */
const declOf = (sel: string, prop: string): string => {
  let value = '';
  for (const r of rules) {
    if (!r.sel.split(',').map((x) => x.trim()).includes(sel)) continue;
    for (const m of r.body.matchAll(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`, 'g'))) value = m[1]!.trim();
  }
  return value;
};
/** :root's custom properties as written, and a value with every var() in it put in, as often as it takes. */
const rootRaw = Object.fromEntries([...block(':root').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const expand = (v: string): string => {
  for (let i = 0; i < 10 && v.includes('var('); i++) v = v.replace(/var\((--[\w-]+)\)/g, (_, k: string) => rootRaw[k] ?? 'UNDEFINED');
  return v;
};

/**
 * Every font-size in theme.css when the soft menus began (soft art phase 3, task 5), as [selector, size before
 * × var(--text-scale)]: the menus change how things look, never how big their text is.
 */
const FONT_SIZES_AT_START: readonly (readonly [string, string])[] = [
  [':root', '18px'],
  ['h1', '32px'],
  ['h2', '24px'],
  ['.big', '24px'],
  ['.banner', '16px'],
  ['.sub', '14px'],
  ['.hint', '16px'],
  ['.head-btn', '14px'],
  ['.badge', '14px'],
  ['.name-btn', '24px'],
  ['.speech', '16px'],
  ['.bar-row > span', '14px'],
  ['.bond-row > span:first-child', '14px'],
  ['.hearts', '18px'],
  ['.bond-step', '14px'],
  ['.trait-card', '16px'],
  ['.looks', '14px'],
  ['.rare', '12px'],
  ['.chip', '13px'],
  ['.rows dt', '13px'],
  ['.stat > span', '12px'],
  ['.from', '14px'],
  ['.food-picker .pixel-btn', '15px'],
  ['.field', '14px'],
  ['textarea.pixel-input', '14px'],
  ['h3', '16px'],
  ['.choice strong', '22px'],
  ['.choice span', '16px'],
  ['.share-link', '13px'],
  ['.kind-label', '14px'],
  ['.plan-round', '12px'],
  ['.plan-move', '15px'],
  ['.bracket-coop', '13px'],
  ['.live-score', '24px'],
  ['.spar-mode strong, .opponent strong', '15px'],
  ['.spar-mode span, .opponent span', '13px'],
  ['.spar-score', '24px'],
  ['.spar-round', '13px'],
  ['.spar-bubble', '14px'],
  ['.narration', '17px'],
  ['.spar-rounds li', '15px'],
  ['.spar-round-no', '12px'],
  ['.locked-watch strong', '18px'],
  ['.actions.five .pixel-btn', '16px'],
  ['.trip-log', '16px'],
  ['.note-text', '20px'],
  ['.game-lines', '20px'],
  ['.game-live.banner', '20px'],
  ['.game-live.paused', '24px'],
  ['.partner-info strong', '17px'],
  ['.partner-info .sub', '13px'],
  ['.partner-why', '15px'],
  ['.combine-confirm h3', '18px'],
  ['.combine-result h3', '22px'],
  ['.journal-tabs a', '15px'],
  ['.journal-tile', '12px'],
  ['.journal-trinkets', '16px'],
  ['.journal-tabs a', '14px'],
  ['.journal-tabs a', '12px'],
  ['.coop-title', '14px'],
  ['.family-pet-name', '17px'],
  ['.family-pet-info .sub', '13px'],
  ['.family-tree h4', '14px'],
  ['.family-card', '14px'],
  ['.family-card.unknown .family-card-name', '18px'],
  ['.family-card-species', '12px'],
  ['.family-tag', '11px'],
  ['.family-group-name', '14px'],
  ['.pond-cast', '24px'],
  ['.stir-btn', '28px'],
  ['.medal', '11px'],
  ['.bond-unlocks', '14px'],
  ['.duo-turn', '20px'],
  ['.duo-bop-score', '20px'],
  ['.duo-bop-time', '24px'],
  ['.diary-date', '16px'],
  ['.diary-card-btn', '16px'],
  ['.postcard-choice', '16px'],
  ['.gift-have', '14px'],
  ['.decor-slots .pixel-btn, .decor-pick .pixel-btn', '15px'],
  ['.news-strip', '16px'],
  ['.world-bar .pixel-btn', '15px'],
  ['.world-panel-head h3', '18px'],
  ['.world-group h4', '14px'],
  ['.spot-play .pixel-btn', '16px'],
  ['.news-count', '14px'],
  ['.pixel-btn.news-next', '15px'],
  ['.backpack-name', '20px'],
  ['.backpack-links .pixel-btn', '15px'],
  ['html.big-text .navbar a', '14.4px'],
  ['html.big-text .world-bar .pixel-btn', '12px'],
  ['.keeper-creator h3', '18px'],
  ['.keeper-options .pixel-btn', '15px'],
  ['html.high-contrast .hearts', '20px'],
];

describe('theme.css: the soft menus (soft art phase 3)', () => {
  it('no notched clip-path is left: corners are rounded, so focus rings and shadows are not clipped', () => {
    expect(css).not.toMatch(/clip-path:\s*polygon/);
    expect(ruleOf('.notch')).toMatch(/border-radius:/);
    expect(ruleOf('.notch')).not.toMatch(/clip-path/);
  });

  it('image-rendering: pixelated is left only on the QR code', () => {
    const pixelated = rules.filter((r) => /image-rendering:\s*(pixelated|crisp-edges)/.test(r.body)).map((r) => r.sel);
    expect(pixelated).toEqual(['.qr']);
  });

  it('every font-size there was when the soft menus began is still there, at the same size, and there is no other', () => {
    const now = rules.flatMap((r) => [...r.body.matchAll(/font-size:\s*calc\(([\d.]+px) \* var\(--text-scale\)\)/g)].map((m) => `${r.sel} → ${m[1]}`));
    expect(FONT_SIZES_AT_START).toHaveLength(94);
    // the same list, duplicates and all (every font-size is written this way: see the bare px test above)
    expect([...now].sort()).toEqual(FONT_SIZES_AT_START.map(([sel, size]) => `${sel} → ${size}`).sort());
  });

  it("the postcard's preview is cut to the card's round corners, so no square rim shows round them on the page", () => {
    // drawCard (src/render/postcard.ts) fills the 1200 × 800 card square with its rim, so the picture shared has no
    // see-through corners, and rounds the cream face over it from 32 units: on the page the canvas is cut to that curve
    expect(declOf('.postcard-preview', 'border-radius')).toBe(`${+(3200 / 1200).toFixed(3)}% / ${3200 / 800}%`);
  });

  it('a button is rounded, raised by a soft shadow, and has its own focus ring', () => {
    expect(declOf('.pixel-btn', 'border-radius')).not.toBe('');
    // the drop shadow is one that is not inset, and only that one moves it off the page
    expect(expand(declOf('.pixel-btn', 'box-shadow')).split(/,(?![^(]*\))/).some((p) => !/^\s*inset\b/.test(p))).toBe(true);
    expect(rules.some((r) => r.sel.split(',').map((s) => s.trim()).includes('.pixel-btn:focus-visible') && /outline:/.test(r.body))).toBe(true);
  });

  it('a pressed button moves down 2 px and loses its drop shadow', () => {
    const pressed = ruleOf('.pixel-btn:active:not(:disabled):not(.is-disabled)');
    expect(pressed).toMatch(/transform: translateY\(2px\);/);
    const shadow = expand(/box-shadow:\s*([^;]+);/.exec(pressed)?.[1] ?? '');
    expect(shadow).not.toBe('');
    // only inset shadows are left: nothing lifts it off the page
    for (const part of shadow.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^inset\b|^none$/);
  });

  it("only blocks that take focus from script and are no control turn their ring off: the headings, the combine message, a game's play area", () => {
    // Each is focused by code (tabindex -1) so focus lands somewhere sensible, and none takes a key or a tap itself, so
    // none needs a ring (a ring there would be a hard dark frame round a heading or a whole game). A game's play area
    // (.game-view, GameShell and KitchenShell) holds focus through a round while the game listens for its keys on the
    // whole page; the tiles and buttons inside keep their own rings (.notch:focus-visible, .pixel-btn:focus-visible).
    const offOnFocus = rules
      .filter((r) => /:focus(?![-\w])/.test(r.sel) && /(?:^|;)\s*outline:\s*none\s*(;|$)/.test(r.body))
      .flatMap((r) => r.sel.split(',').map((x) => x.trim()));
    expect(offOnFocus.sort()).toEqual([
      '.live-spar h3:focus', '.combine-confirm h3:focus', '.combine-result h3:focus', '.combine-blocked:focus',
      '.family-tree h3:focus', '.world-panel-head h3:focus', '.keeper-creator h3:focus', '.game-view:focus',
    ].sort());
    expect(rules.some((r) => r.sel.includes('.game-view:focus-visible'))).toBe(false);
  });

  it('every focus ring is a solid line at least 3 px wide, 3:1 or more against every light surface it can sit on', () => {
    const off = (r: { body: string }) => /(?:^|;)\s*outline:\s*none\s*(;|$)/.test(r.body);
    const rings = rules.filter((r) => r.sel.includes(':focus-visible') && /outline(-color)?:/.test(r.body) && !off(r));
    expect(rings.length).toBeGreaterThan(3);
    // a control whose own ring is turned off has it drawn round a block that holds it (a :has() rule), as the name does
    for (const r of rules.filter((x) => x.sel.includes(':focus-visible') && off(x))) {
      for (const sel of r.sel.split(',').map((x) => x.trim())) {
        expect(rings.some((x) => x.sel.includes(`:has(> ${sel})`)), `${sel}: its ring is drawn round its block`).toBe(true);
      }
    }
    for (const r of rings) {
      const outline = /(?:^|;)\s*outline:\s*([\d.]+)px solid (var\(--[\w-]+\))/.exec(r.body);
      const color = /outline-color:\s*(var\(--[\w-]+\))/.exec(r.body)?.[1] ?? outline?.[2];
      expect(color, `${r.sel}: a palette colour`).toBeDefined();
      if (/(?:^|;)\s*outline:/.test(r.body)) {
        expect(outline, `${r.sel}: solid`).not.toBeNull();
        expect(Number(outline![1]), r.sel).toBeGreaterThanOrEqual(3);
      }
      const palette = r.sel.startsWith('html.high-contrast') ? hc : root;
      const ring = palette[/--[\w-]+/.exec(color!)![0]]!;
      for (const surface of ['--bg', '--panel', '--sand', '--butter', '--frost']) {
        expect(contrast(ring, palette[surface]!), `${r.sel} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('theme.css: the final review fixes (soft art phase 3)', () => {
  /** The hex colours a value names, its var()s put in from `palette` (as often as it takes). */
  const coloursIn = (v: string, palette: Record<string, string>): string[] => {
    for (let i = 0; i < 10 && v.includes('var('); i++) v = v.replace(/var\((--[\w-]+)\)/g, (_, k: string) => palette[k] ?? rootRaw[k] ?? 'UNDEFINED');
    return [...v.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0]);
  };

  it('high contrast: the game shapes edged in plum before the soft menus keep a dark edge, 3:1 or more on what is round them and in them', () => {
    // [selector, the border colour properties it needs, the surfaces round or in the shape that edge meets]
    const shapes: readonly [string, readonly string[], readonly string[]][] = [
      // the catch zone's sides meet the water (every stop of its gradient) and the zone's own cream
      ['.pond-zone', ['border-left-color', 'border-right-color'], [...coloursIn(declOf('.pond-water', 'background'), hc), '--cream']],
      ['.pond-water', ['border-color'], ['--bg', '--panel', '--sand', '--butter', '--frost']],
      ['.pixel-canvas.game-canvas', ['border-color'], ['--bg', '--panel', '--sand', '--butter', '--frost']],
      ['.stir-stage', ['border-color'], ['--bg', '--panel', '--sand', '--butter', '--frost']],
      ['.note-paper', ['border-color'], ['--bg', '--cream']],
      ['.medal', ['border-color'], ['--bg', '--panel', '--sand', '--butter', '--frost', ...coloursIn(declOf('.medal-silver', 'background') + declOf('.medal-gold', 'background'), hc)]],
    ];
    for (const [sel, props, surfaces] of shapes) {
      // the base rule keeps its border widths: high contrast only colours them
      expect(declOf(sel, 'border') || declOf(sel, 'border-left'), sel).toMatch(/^\d+px solid /);
      for (const prop of props) {
        const value = declOf(`html.high-contrast ${sel}`, prop);
        expect(value, `${sel} ${prop}`).toBe('var(--deep-plum)');
        const edge = hc['--deep-plum']!;
        for (const s of surfaces) {
          const surface = s.startsWith('--') ? hc[s]! : s;
          expect(contrast(edge, surface), `${sel} ${prop} on ${s}`).toBeGreaterThanOrEqual(3);
        }
      }
      expect(declOf(`html.high-contrast ${sel}`, 'border'), `${sel}: no width changes`).toBe('');
    }
  });

  it('Plain corners turns every shadow off, on every element: the four shadow tokens, every other shadow, and .notch corners', () => {
    const plain = ruleOf('.plain-corners');
    for (const token of ['--raised', '--lift', '--float', '--sunk']) expect(plain, token).toMatch(new RegExp(`${token}:\\s*none;`));
    // the tokens are every shadow token there is: a new one would need adding above
    const tokens = new Set(rules.flatMap((r) => [...r.body.matchAll(/box-shadow:\s*([^;]+)/g)].flatMap((m) => [...m[1]!.matchAll(/var\((--[\w-]+)\)/g)].map((v) => v[1]!))));
    expect([...tokens].filter((t) => !/^--(lit|shade)$/.test(t)).sort()).toEqual(['--float', '--lift', '--raised', '--sunk']);
    expect(declOf('.plain-corners .notch', 'border-radius')).toBe('0');
    // every element and its ::before and ::after: important, so no later or more specific rule puts a shadow back
    for (const sel of ['.plain-corners *', '.plain-corners *::before', '.plain-corners *::after']) {
      expect(declOf(sel, 'box-shadow'), sel).toBe('none !important');
    }
    // the only shadows it leaves are an input's rim: a crisp inset line, no blur and no token
    const kept = rules.filter((r) => r.sel.startsWith('.plain-corners') && /box-shadow:/.test(r.body) && !r.sel.includes('*'));
    expect(kept.map((r) => r.sel)).toEqual(['.plain-corners .pixel-input, .plain-corners .share-link']);
    for (const r of kept) {
      const shadow = /box-shadow:\s*([^;]+)/.exec(r.body)![1]!;
      expect(shadow).not.toMatch(/var\(/);
      for (const part of shadow.replace(/\s*!important$/, '').split(/,(?![^(]*\))/)) {
        expect(part.trim(), `${r.sel}: inset`).toMatch(/^inset\b/);
        const lengths = part.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px|\b0\b/g) ?? [];
        expect(parseFloat(lengths[2] ?? '0'), `${r.sel}: no blur`).toBe(0);
      }
    }
  });

  it('nothing moves in steps any more: every animation eases smoothly, as the soft art does', () => {
    const timed = rules.filter((r) => /(?:^|;)\s*animation(-timing-function)?:/.test(r.body));
    expect(timed.length).toBeGreaterThan(5);
    for (const r of timed) expect(r.body, r.sel).not.toMatch(/steps\(|step-start|step-end/);
    // same durations; reduced motion still turns them off (the first rule for each is the moving one)
    const first = (sel: string): string => /animation:\s*([^;]+);/.exec(ruleOf(sel))![1]!.trim();
    expect(first('.wobble')).toBe('wobble 1.2s ease-in-out infinite');
    expect(first('.trick-spin')).toBe('trick-spin 0.8s ease-in-out');
    expect(first('.trick-hop')).toBe('trick-hop 0.6s ease-in-out');
    expect(first('.trick-dance')).toBe('trick-dance 0.9s ease-in-out');
    expect(declOf('.wobble', 'animation')).toBe('none');
    expect(declOf('.trick-spin', 'animation')).toBe('none');
  });
});
