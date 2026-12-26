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
  /** Rounded (a border radius on any corner), as the soft menus' controls are. */
  rounded: boolean;
  style: string;
  width: number;
  offset: number;
  /**
   * How far outside what the control paints its ring begins, in CSS px (negative: the ring covers it). What it paints is
   * its border box when it has a background, a border or a shadow, and else its content box (a bare button round a
   * picture, whose padding is only room to tap).
   */
  gap: number;
  /** The ring's colour against the first opaque background round the control. */
  contrast: number;
  /** Text outside the control that the ring is drawn over, if any. */
  overText: string[];
  /** The ancestors whose overflow, clip-path or paint containment clips part of the ring, if any. */
  clippedBy: string[];
}

/**
 * The focused element's focus ring (its outline, or, where its own is off, the outline a block round it draws for it: the
 * pet's name and the line under it), or null when nothing but the page has focus.
 */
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
    const own = getComputedStyle(el);
    let box: HTMLElement = el;
    if (own.outlineStyle === 'none') {
      for (let e: HTMLElement | null = el.parentElement; e && e !== document.body; e = e.parentElement) {
        if (getComputedStyle(e).outlineStyle !== 'none') { box = e; break; }
      }
    }
    const s = getComputedStyle(box);
    const width = parseFloat(s.outlineWidth) || 0;
    const offset = parseFloat(s.outlineOffset) || 0;
    let bg: RGBA = [255, 255, 255, 1];
    for (let e: HTMLElement | null = box.parentElement; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c[3] === 1) { bg = c; break; }
    }
    const [hi, lo] = [lum(parse(s.outlineColor)), lum(bg)].sort((a, b) => b - a);
    const r = box.getBoundingClientRect();
    const out = offset + width;
    const px = (v: string): number => parseFloat(v) || 0;
    const paints = parse(s.backgroundColor)[3] > 0 || s.backgroundImage !== 'none' || s.boxShadow !== 'none'
      || ['top', 'right', 'bottom', 'left'].some((side) => px(s.getPropertyValue(`border-${side}-width`)) > 0 && s.getPropertyValue(`border-${side}-style`) !== 'none');
    const inset = paints ? 0 : Math.min(px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom), px(s.paddingLeft));
    const gap = offset + inset;
    const ring = { left: r.left - out, top: r.top - out, right: r.right + out, bottom: r.bottom + out };
    // the ring's band: inside `ring`, outside the outline's inner edge
    const inner = { left: r.left - offset, top: r.top - offset, right: r.right + offset, bottom: r.bottom + offset };
    const overText: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || box.contains(n) || n.parentElement?.closest('[aria-hidden="true"], .visually-hidden')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const t of Array.from(range.getClientRects())) {
        const meets = t.right > ring.left + 0.5 && t.left < ring.right - 0.5 && t.bottom > ring.top + 0.5 && t.top < ring.bottom - 0.5;
        const within = t.left >= inner.left && t.right <= inner.right && t.top >= inner.top && t.bottom <= inner.bottom;
        if (meets && !within) { overText.push(n.textContent.trim().slice(0, 30)); break; }
      }
    }
    const clippedBy: string[] = [];
    for (let e: HTMLElement | null = box.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const b = e.getBoundingClientRect();
      // a clip-path clips to (at most) the border box; overflow and paint containment to the padding box
      const byPath = cs.clipPath !== 'none';
      const byPaint = /\b(paint|strict|content)\b/.test(cs.contain);
      const clipsX = byPath || byPaint || cs.overflowX !== 'visible', clipsY = byPath || byPaint || cs.overflowY !== 'visible';
      if (!clipsX && !clipsY) continue;
      const box = byPath && !byPaint && cs.overflowX === 'visible' && cs.overflowY === 'visible'
        ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom }
        : { left: b.left + e.clientLeft, top: b.top + e.clientTop, right: b.left + e.clientLeft + e.clientWidth, bottom: b.top + e.clientTop + e.clientHeight };
      if ((clipsX && (ring.left < box.left - 0.5 || ring.right > box.right + 0.5)) || (clipsY && (ring.top < box.top - 0.5 || ring.bottom > box.bottom + 0.5))) {
        clippedBy.push(`${e.tagName.toLowerCase()}.${String(e.className)}`);
      }
    }
    return {
      label: `${el.tagName.toLowerCase()}.${String(el.className)} '${(el.textContent ?? '').trim().slice(0, 30)}'${box === el ? '' : ' (its ring round its block)'}`,
      rounded: [own.borderTopLeftRadius, own.borderTopRightRadius, own.borderBottomRightRadius, own.borderBottomLeftRadius].some((v) => parseFloat(v) > 0),
      style: s.outlineStyle,
      width,
      offset,
      gap,
      overText,
      contrast: (hi! + 0.05) / (lo! + 0.05),
      clippedBy,
    };
  });
}

/**
 * Square corners left behind rounded ones: a box that paints (a background or a border) with a square corner, and a
 * child that paints with a rounded corner in the same place (within 2 px), so the square shows round the curve. The
 * page itself (a box the size of the screen) is left out. Each as "parent > child (corner)".
 */
export async function squareBehindRounded(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const vw = innerWidth, vh = innerHeight;
    const alpha = (c: string): number => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return 0;
      const p = m[1]!.split(/[,/ ]+/).filter(Boolean).map(Number);
      return p.length > 3 ? p[3]! : 1;
    };
    const paints = (cs: CSSStyleDeclaration): boolean => alpha(cs.backgroundColor) > 0 || cs.backgroundImage !== 'none'
      || ['top', 'right', 'bottom', 'left'].some((s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0
        && cs.getPropertyValue(`border-${s}-style`) !== 'none' && alpha(cs.getPropertyValue(`border-${s}-color`)) > 0);
    const radii = (cs: CSSStyleDeclaration): number[] =>
      [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0);
    const corners = (r: DOMRect): number[][] => [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]];
    const shown = (e: Element): boolean => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };
    const name = (e: Element): string => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`;
    const where = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
    for (const parent of Array.from(document.querySelectorAll('body *'))) {
      if (!shown(parent) || parent instanceof HTMLCanvasElement || parent instanceof HTMLImageElement) continue;
      const pcs = getComputedStyle(parent);
      if (!paints(pcs)) continue;
      const pr = parent.getBoundingClientRect();
      if (pr.width >= vw - 1 && pr.height >= vh - 1) continue;
      const pRad = radii(pcs), pc = corners(pr);
      for (const child of Array.from(parent.querySelectorAll('*'))) {
        if (!shown(child)) continue;
        const ccs = getComputedStyle(child);
        if (!paints(ccs)) continue;
        const cRad = radii(ccs), cc = corners(child.getBoundingClientRect());
        for (let k = 0; k < 4; k++) {
          if (pRad[k]! < 0.5 && cRad[k]! >= 2 && Math.abs(cc[k]![0]! - pc[k]![0]!) <= 2 && Math.abs(cc[k]![1]! - pc[k]![1]!) <= 2) {
            out.add(`${name(parent)} > ${name(child)} (${where[k]})`);
          }
        }
      }
    }
    return [...out];
  });
}
