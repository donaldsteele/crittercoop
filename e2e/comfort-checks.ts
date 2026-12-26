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

/** How many controls match the selector, and those smaller than a 44 × 44 CSS px tap target. */
export async function smallTargets(page: Page, selector: string): Promise<{ count: number; small: string[] }> {
  return page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((el) => el.getBoundingClientRect().width > 0);
    const small = els
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44 - 0.5 || r.width < 44 - 0.5)
      .map(({ el, r }) => `${el.tagName.toLowerCase()}.${el.className} '${(el.textContent ?? '').trim().slice(0, 30)}' ${Math.round(r.width)}×${Math.round(r.height)}`);
    return { count: els.length, small };
  }, selector);
}

export interface FocusRing {
  label: string;
  /** Rounded (a border radius), as the soft menus' controls are. */
  rounded: boolean;
  style: string;
  width: number;
  offset: number;
  /** The ring's colour against the first opaque background round the control. */
  contrast: number;
  /** The ancestors whose overflow clips part of the ring, if any. */
  clippedBy: string[];
}

/** The focused element's focus ring (its outline), or null when nothing but the page has focus. */
export async function focusRing(page: Page): Promise<FocusRing | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || el === document.documentElement) return null;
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
    const s = getComputedStyle(el);
    const width = parseFloat(s.outlineWidth) || 0;
    const offset = parseFloat(s.outlineOffset) || 0;
    let bg: RGBA = [255, 255, 255, 1];
    for (let e: HTMLElement | null = el.parentElement; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c[3] === 1) { bg = c; break; }
    }
    const [hi, lo] = [lum(parse(s.outlineColor)), lum(bg)].sort((a, b) => b - a);
    const r = el.getBoundingClientRect();
    const out = offset + width;
    const ring = { left: r.left - out, top: r.top - out, right: r.right + out, bottom: r.bottom + out };
    const clippedBy: string[] = [];
    for (let e: HTMLElement | null = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const clipsX = cs.overflowX !== 'visible', clipsY = cs.overflowY !== 'visible';
      if (!clipsX && !clipsY) continue;
      // the clip is the padding box: inside the borders
      const b = e.getBoundingClientRect();
      const box = { left: b.left + e.clientLeft, top: b.top + e.clientTop, right: b.left + e.clientLeft + e.clientWidth, bottom: b.top + e.clientTop + e.clientHeight };
      if ((clipsX && (ring.left < box.left - 0.5 || ring.right > box.right + 0.5)) || (clipsY && (ring.top < box.top - 0.5 || ring.bottom > box.bottom + 0.5))) {
        clippedBy.push(`${e.tagName.toLowerCase()}.${String(e.className)}`);
      }
    }
    return {
      label: `${el.tagName.toLowerCase()}.${String(el.className)} '${(el.textContent ?? '').trim().slice(0, 30)}'`,
      rounded: parseFloat(s.borderTopLeftRadius) > 0,
      style: s.outlineStyle,
      width,
      offset,
      contrast: (hi! + 0.05) / (lo! + 0.05),
      clippedBy,
    };
  });
}
