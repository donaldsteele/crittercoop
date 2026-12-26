/**
 * A 2D context for tests that flattens every filled path into polygons (in the outermost coordinates), with the clips
 * in force when it was filled, so a test can ask whether a point was painted and how wide a row of paint is. It
 * follows translate/scale/rotate/transform/setTransform and save/restore (clips included). Strokes, images and text
 * paint nothing here; gradients are stubs. Fills use the nonzero rule, as the canvas does by default.
 */
type Matrix = [number, number, number, number, number, number];
type Poly = [number, number][];
interface Fill { polys: Poly[]; clips: Poly[][]; style: unknown }

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const TAU = Math.PI * 2;

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Nonzero winding of the point about every polygon of one path. */
function inside(polys: readonly Poly[], x: number, y: number): boolean {
  let w = 0;
  for (const p of polys) {
    for (let i = 0; i < p.length; i++) {
      const [x0, y0] = p[i]!, [x1, y1] = p[(i + 1) % p.length]!;
      const cross = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
      if (y0 <= y) { if (y1 > y && cross > 0) w++; } else if (y1 <= y && cross < 0) w--;
    }
  }
  return w !== 0;
}

export function fillCtx(): {
  ctx: CanvasRenderingContext2D;
  fills: Fill[];
  /** True when some fill covers (x, y), inside its clips. */
  paintedAt(x: number, y: number): boolean;
  /** The painted run of row `y` that holds `x` (stepping `step` at a time), or null when (x, y) is not painted. */
  span(y: number, x: number, step?: number): [number, number] | null;
} {
  let m: Matrix = [...IDENTITY];
  let clips: Poly[][] = [];
  const stack: { m: Matrix; clips: Poly[][] }[] = [];
  let polys: Poly[] = [];
  let cur: Poly | null = null;
  const fills: Fill[] = [];

  const out = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const add = (x: number, y: number): void => {
    if (!cur) { cur = []; polys.push(cur); }
    cur.push(out(x, y));
  };
  let last: [number, number] = [0, 0]; // the current point, in user units
  let start: [number, number] = [0, 0]; // where the current subpath began
  const to = (x: number, y: number): void => { if (!cur) start = [x, y]; add(x, y); last = [x, y]; };
  const curve = (pts: (t: number) => [number, number], n = 12): void => {
    for (let i = 1; i <= n; i++) { const [x, y] = pts(i / n); to(x, y); }
  };
  /** An arc of an ellipse (rx, ry, turned by rot) from a0 to a1, the canvas way round. */
  const arcPts = (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw: boolean): void => {
    let sweep = a1 - a0;
    if (!ccw && sweep < 0) sweep = sweep % TAU + TAU;
    if (ccw && sweep > 0) sweep = sweep % TAU - TAU;
    if (Math.abs(a1 - a0) >= TAU) sweep = ccw ? -TAU : TAU;
    const n = Math.max(4, Math.ceil(Math.abs(sweep) / TAU * 48));
    const at = (a: number): [number, number] => [
      x + rx * Math.cos(a) * Math.cos(rot) - ry * Math.sin(a) * Math.sin(rot),
      y + rx * Math.cos(a) * Math.sin(rot) + ry * Math.sin(a) * Math.cos(rot),
    ];
    for (let i = 0; i <= n; i++) { const [px, py] = at(a0 + sweep * (i / n)); to(px, py); }
  };

  const target: Record<string, unknown> = {
    save: () => void stack.push({ m: [...m] as Matrix, clips: [...clips] }),
    restore: () => { const s = stack.pop(); if (s) { m = s.m; clips = s.clips; } },
    translate: (x: number, y: number) => void (m = multiply(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (m = multiply(m, [x, 0, 0, y, 0, 0])),
    rotate: (a: number) => void (m = multiply(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0])),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = multiply(m, [a, b, c, d, e, f])),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = [a, b, c, d, e, f]),
    resetTransform: () => void (m = [...IDENTITY]),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    beginPath: () => { polys = []; cur = null; },
    moveTo: (x: number, y: number) => { cur = null; to(x, y); },
    lineTo: (x: number, y: number) => to(x, y),
    // the next segment starts a new subpath where this one began
    closePath: () => { cur = null; last = start; },
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => {
      const [x0, y0] = last;
      curve((t) => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y]);
    },
    bezierCurveTo: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => {
      const [x0, y0] = last;
      curve((t) => {
        const u = 1 - t;
        return [u ** 3 * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t ** 3 * x, u ** 3 * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t ** 3 * y];
      });
    },
    arc: (x: number, y: number, r: number, a0: number, a1: number, ccw = false) => arcPts(x, y, r, r, 0, a0, a1, ccw),
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) => arcPts(x, y, rx, ry, rot, a0, a1, ccw),
    // the canvas way: a line to where a circle of radius r touches both lines (current point to p1, p1 to p2), then
    // round it; a zero radius, or no corner to round, is a line to p1
    arcTo: (x1: number, y1: number, x2: number, y2: number, r: number) => {
      const [x0, y0] = last;
      const ax = x0 - x1, ay = y0 - y1, bx = x2 - x1, by = y2 - y1;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      const cross = ax * by - ay * bx;
      if (!(r > 0) || la === 0 || lb === 0 || Math.abs(cross) < 1e-9 * la * lb) { to(x1, y1); return; }
      const half = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) / 2;
      const d = r / Math.tan(half); // from p1 to where the circle touches each line
      const [ux, uy, vx, vy] = [ax / la, ay / la, bx / lb, by / lb];
      const bis = Math.hypot(ux + vx, uy + vy);
      const cx = x1 + ((ux + vx) / bis) * (r / Math.sin(half)), cy = y1 + ((uy + vy) / bis) * (r / Math.sin(half));
      to(x1 + ux * d, y1 + uy * d);
      arcPts(cx, cy, r, r, 0, Math.atan2(y1 + uy * d - cy, x1 + ux * d - cx), Math.atan2(y1 + vy * d - cy, x1 + vx * d - cx), cross > 0);
    },
    rect: (x: number, y: number, w: number, h: number) => { cur = null; to(x, y); to(x + w, y); to(x + w, y + h); to(x, y + h); cur = null; },
    fill: () => void fills.push({ polys: polys.map((p) => [...p]), clips: [...clips], style: target.fillStyle }),
    clip: () => { clips = [...clips, polys.map((p) => [...p])]; },
    fillRect: (x: number, y: number, w: number, h: number) => {
      const r: Poly = [out(x, y), out(x + w, y), out(x + w, y + h), out(x, y + h)];
      fills.push({ polys: [r], clips: [...clips], style: target.fillStyle });
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 0 }),
  };
  const ctx = new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key as string];
      if (typeof key !== 'string' || key === 'then') return undefined;
      return () => undefined;
    },
    set(t, key, value) { t[key as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;

  const paintedAt = (x: number, y: number): boolean =>
    fills.some((f) => inside(f.polys, x, y) && f.clips.every((c) => inside(c, x, y)));
  const span = (y: number, x: number, step = 0.05): [number, number] | null => {
    if (!paintedAt(x, y)) return null;
    let x0 = x, x1 = x;
    while (paintedAt(x0 - step, y) && x0 > x - 1000) x0 -= step;
    while (paintedAt(x1 + step, y) && x1 < x + 1000) x1 += step;
    return [x0, x1];
  };
  return { ctx, fills, paintedAt, span };
}
