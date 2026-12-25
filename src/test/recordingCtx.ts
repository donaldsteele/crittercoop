/**
 * A 2D context for tests that records every call and works out where things were drawn. It follows
 * translate/scale/rotate/save/restore/setTransform/transform, and reports the bounding box (in the outermost
 * coordinates) of every filled or stroked path, fillRect/strokeRect and drawImage. Gradients are stubs.
 */
type Matrix = [number, number, number, number, number, number];
interface Box { x0: number; y0: number; x1: number; y1: number }

/** Context properties (not methods): reading one before it is set gives undefined. */
const PROPERTIES = new Set([
  'canvas', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign', 'textBaseline',
  'direction', 'globalAlpha', 'globalCompositeOperation', 'imageSmoothingEnabled', 'imageSmoothingQuality', 'shadowBlur', 'shadowColor',
  'shadowOffsetX', 'shadowOffsetY', 'filter', 'fontKerning', 'letterSpacing', 'textRendering', 'wordSpacing',
]);

/** Keys that are not context methods but that callers probe for; they read as undefined, never as a recorded method. */
const NOT_METHODS = new Set(['then', 'asymmetricMatch', 'toJSON', 'nodeType', '$$typeof']);

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function recordingCtx(): { ctx: CanvasRenderingContext2D; ops: unknown[][]; bounds(): Box | null } {
  const ops: unknown[][] = [];
  let m: Matrix = [...IDENTITY];
  const stack: Matrix[] = [];
  let total: Box | null = null;
  let path: Box | null = null;

  const grow = (b: Box | null, x: number, y: number): Box =>
    b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
  const point = (b: Box | null, x: number, y: number): Box => grow(b, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
  const addPoint = (x: number, y: number): void => void (path = point(path, x, y));
  const addRect = (x: number, y: number, w: number, h: number, into: 'path' | 'total'): void => {
    let b = into === 'path' ? path : total;
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) b = point(b, px!, py!);
    if (into === 'path') path = b;
    else total = b;
  };
  /** Half the line width in outermost pixels (the transform's scale applies to it). */
  const halfLine = (): number => ((Number(target.lineWidth) || 1) / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const flush = (pad = 0): void => {
    if (!path) return;
    const b = { x0: path.x0 - pad, y0: path.y0 - pad, x1: path.x1 + pad, y1: path.y1 + pad };
    total = total ? grow(grow(total, b.x0, b.y0), b.x1, b.y1) : b;
  };

  const gradient = (): unknown => ({ addColorStop: (...a: unknown[]) => void ops.push(['addColorStop', ...a]) });
  const rec = (name: string, fn?: (...a: number[]) => void) => (...a: unknown[]): void => {
    ops.push([name, ...a]);
    fn?.(...(a as number[]));
  };

  const target: Record<string, unknown> = {
    save: rec('save', () => stack.push([...m] as Matrix)),
    restore: rec('restore', () => void (m = stack.pop() ?? m)),
    translate: rec('translate', (x, y) => void (m = multiply(m, [1, 0, 0, 1, x, y]))),
    scale: rec('scale', (x, y) => void (m = multiply(m, [x, 0, 0, y, 0, 0]))),
    rotate: rec('rotate', (a) => void (m = multiply(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]))),
    transform: rec('transform', (a, b, c, d, e, f) => void (m = multiply(m, [a, b, c, d, e, f]))),
    setTransform: rec('setTransform', (a, b, c, d, e, f) => void (m = [a, b, c, d, e, f])),
    resetTransform: rec('resetTransform', () => void (m = [...IDENTITY])),
    beginPath: rec('beginPath', () => void (path = null)),
    closePath: rec('closePath'),
    moveTo: rec('moveTo', (x, y) => addPoint(x, y)),
    lineTo: rec('lineTo', (x, y) => addPoint(x, y)),
    quadraticCurveTo: rec('quadraticCurveTo', (cx, cy, x, y) => { addPoint(cx, cy); addPoint(x, y); }),
    bezierCurveTo: rec('bezierCurveTo', (a, b, c, d, x, y) => { addPoint(a, b); addPoint(c, d); addPoint(x, y); }),
    arc: rec('arc', (x, y, r) => addRect(x - r, y - r, 2 * r, 2 * r, 'path')),
    arcTo: rec('arcTo', (x1, y1, x2, y2) => { addPoint(x1, y1); addPoint(x2, y2); }),
    ellipse: rec('ellipse', (x, y, rx, ry, rot) => {
      const ex = Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot));
      const ey = Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot));
      addRect(x - ex, y - ey, 2 * ex, 2 * ey, 'path');
    }),
    rect: rec('rect', (x, y, w, h) => addRect(x, y, w, h, 'path')),
    roundRect: rec('roundRect', (x, y, w, h) => addRect(x, y, w, h, 'path')),
    fill: rec('fill', () => flush()),
    stroke: rec('stroke', () => flush(halfLine())),
    clip: rec('clip'),
    fillRect: rec('fillRect', (x, y, w, h) => addRect(x, y, w, h, 'total')),
    strokeRect: rec('strokeRect', (x, y, w, h) => { const p = halfLine(); addRect(x - p, y - p, w + 2 * p, h + 2 * p, 'total'); }),
    clearRect: rec('clearRect'),
    drawImage: (...a: unknown[]): void => {
      ops.push(['drawImage', ...a]);
      const img = a[0] as { width?: number; height?: number };
      const n = a.slice(1) as number[];
      if (n.length >= 8) addRect(n[4]!, n[5]!, n[6]!, n[7]!, 'total');
      else if (n.length >= 4) addRect(n[0]!, n[1]!, n[2]!, n[3]!, 'total');
      else addRect(n[0]!, n[1]!, img.width ?? 0, img.height ?? 0, 'total');
    },
    createLinearGradient: (...a: unknown[]) => (ops.push(['createLinearGradient', ...a]), gradient()),
    createRadialGradient: (...a: unknown[]) => (ops.push(['createRadialGradient', ...a]), gradient()),
    fillText: rec('fillText'),
    strokeText: rec('strokeText'),
    setLineDash: rec('setLineDash'),
    createPattern: (...a: unknown[]) => (ops.push(['createPattern', ...a]), {}),
    measureText: () => ({ width: 0 }),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
  };

  // Property writes (fillStyle, lineWidth, imageSmoothingEnabled ...) are kept on the target and also logged.
  const ctx = new Proxy(target, {
    set(t, key, value) {
      t[key as string] = value;
      ops.push(['set', key, value]);
      return true;
    },
    get(t, key) {
      if (key in t) return t[key as string];
      // Any other method is recorded and does nothing; properties not yet set read as undefined, and so do the keys
      // other code probes for (a promise's then, a test matcher's asymmetricMatch, toJSON, a DOM node's nodeType, a
      // Preact element's $$typeof, and every symbol), so the context is never mistaken for one of those.
      if (typeof key !== 'string' || PROPERTIES.has(key) || NOT_METHODS.has(key)) return undefined;
      return (...a: unknown[]): undefined => void ops.push([key, ...a]);
    },
  }) as unknown as CanvasRenderingContext2D;

  return { ctx, ops, bounds: () => (total ? { ...total } : null) };
}
