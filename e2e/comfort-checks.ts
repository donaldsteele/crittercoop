import type { Page } from '@playwright/test';

/** How far the page scrolls sideways past the viewport, in px. */
export async function sideScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * Labels (buttons, links, tabs, chips, headings, the pet card's row labels) whose text runs out of their own box, or
 * whose box sticks out of the box it sits in: a label cut off, or pushing into its neighbour.
 */
export async function cutLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const name = (el: Element): string => `${el.tagName.toLowerCase()}.${String(el.className)} '${(el.textContent ?? '').trim().slice(0, 30)}'`;
    const labels = 'button, a, [role="tab"], label, .chip, h1, h2, h3, dt, .bar-row > span, .bond-row > span, .stat > span';
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>(labels))) {
      if (el.closest('canvas, svg, .visually-hidden')) continue;
      const box = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (box.width === 0 || box.height === 0 || cs.visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      if (Array.from(range.getClientRects()).some((r) => r.width > 0 && (r.right > box.right + 2 || r.left < box.left - 2))) {
        out.push(`${name(el)}: its text runs out of its box`);
      }
      const parent = el.parentElement;
      if (!parent || cs.position === 'absolute' || cs.position === 'fixed') continue;
      const ps = getComputedStyle(parent);
      if (ps.overflowX === 'auto' || ps.overflowX === 'scroll') continue;
      const pb = parent.getBoundingClientRect();
      const over = Math.max(box.right - pb.right, pb.left - box.left);
      if (over > 1.5) out.push(`${name(el)}: sticks out of ${name(parent).slice(0, 40)} by ${Math.round(over)}px`);
    }
    return out;
  });
}

/** Visible text whose colour, over its first opaque background, is below WCAG AA. */
export async function lowContrastText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type RGBA = [number, number, number, number];
    const parse = (s: string): RGBA => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return [0, 0, 0, 0];
      const p = m[1]!.split(/[,/ ]+/).filter(Boolean).map(Number);
      return [p[0]!, p[1]!, p[2]!, p.length > 3 ? p[3]! : 1];
    };
    const lum = (c: RGBA): number => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const blend = (fg: RGBA, bg: RGBA): RGBA => [
      fg[0] * fg[3] + bg[0] * (1 - fg[3]),
      fg[1] * fg[3] + bg[1] * (1 - fg[3]),
      fg[2] * fg[3] + bg[2] * (1 - fg[3]),
      1,
    ];
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      if (el.closest('canvas, svg, .visually-hidden')) continue;
      const text = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => (n.textContent ?? '').trim())
        .join(' ')
        .trim();
      if (!text) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      let opacity = 1;
      for (let e: HTMLElement | null = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
      const fg = parse(cs.color);
      fg[3] *= opacity;
      let bg: RGBA | null = null;
      for (let e: HTMLElement | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c[3] === 1) { bg = c; break; }
      }
      if (!bg) {
        const h = parse(getComputedStyle(document.documentElement).backgroundColor);
        bg = h[3] === 1 ? h : [255, 255, 255, 1];
      }
      const f = blend(fg, bg);
      const [hi, lo] = [lum(f), lum(bg)].sort((a, b) => b - a);
      const ratio = (hi! + 0.05) / (lo! + 0.05);
      const size = parseFloat(cs.fontSize);
      const bold = parseInt(cs.fontWeight, 10) >= 700;
      const large = size >= 24 || (bold && size >= 18.66);
      if (ratio < (large ? 3 : 4.5)) {
        out.push(`${el.tagName.toLowerCase()}.${el.className} '${text.slice(0, 40)}' ${ratio.toFixed(2)}`);
      }
    }
    return out;
  });
}
