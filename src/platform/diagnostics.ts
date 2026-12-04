// A small freeze log for "Settings → Freeze report". It records when frames stop being drawn, when the browser drops a
// canvas, slow frames, errors and screen changes, so a player can paste what happened after the screen froze.
// Nothing personal goes in: screens are logged by name only (no pet ids, no share codes), and the log stays on the
// device until the player copies it.

declare const __APP_VERSION__: string;

export interface DiagEntry { t: number; kind: string; detail?: string }

const KEY = 'crittercoop-diag';
/** The most entries kept; older ones drop off. */
export const MAX_ENTRIES = 150;
/** A visible page that goes this long without drawing a frame has stalled (60 fps is 17 ms a frame). */
export const STALL_MS = 700;
/** Slow frames are logged from this long. */
const SLOW_FRAME_MS = 200;

let log: DiagEntry[] = load();
let started = false;

function load(): DiagEntry[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DiagEntry[]).slice(-MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // ignore: the log is a help, not a requirement
  }
}

/** Add one entry to the log, keeping the newest MAX_ENTRIES, and keep it across a restart. */
export function record(kind: string, detail?: string, t: number = Date.now()): void {
  log.push(detail === undefined ? { t, kind } : { t, kind, detail });
  if (log.length > MAX_ENTRIES) log = log.slice(-MAX_ENTRIES);
  persist();
}

/** The entries so far, oldest first. */
export function entries(): readonly DiagEntry[] {
  return log;
}

/** Forget every entry. For tests. */
export function clearDiagnostics(): void {
  log = [];
  persist();
}

/** The screen a hash shows, without the ids or codes after it: `#/pet/abc` → `pet`, `#/` → `home`. */
export function screenName(hash: string): string {
  const first = hash.replace(/^#\/?/, '').split('/')[0] ?? '';
  return /^[a-z]+$/.test(first) ? first : 'home';
}

/**
 * Follows the gaps between animation frames. `frame(at)` returns the gap in ms when it was a stall: the page was
 * visible the whole time, yet no frame was drawn for STALL_MS or more. A gap that spans the page being hidden is not
 * a stall, since browsers stop drawing hidden pages.
 */
export function frameWatch(): { frame: (at: number) => number | null; visibility: (at: number) => void } {
  let last: number | null = null;
  let changedAt = -Infinity;
  return {
    frame(at) {
      const prev = last;
      last = at;
      if (prev === null || changedAt >= prev) return null;
      const gap = at - prev;
      return gap >= STALL_MS ? gap : null;
    },
    visibility(at) {
      changedAt = at;
    },
  };
}

const canvasCount = (): number => document.querySelectorAll('canvas').length;

/** Start logging (once). Safe where the browser lacks any of the APIs used. */
export function startDiagnostics(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  record('start', `v${__APP_VERSION__} ${screenName(location.hash)}`);

  window.addEventListener('hashchange', () => record('screen', screenName(location.hash)));
  window.addEventListener('pageshow', (e) => record('pageshow', e.persisted ? 'from cache' : undefined));
  window.addEventListener('error', (e) => record('error', String(e.message).slice(0, 200)));
  window.addEventListener('unhandledrejection', (e) => record('error', `rejected: ${String(e.reason).slice(0, 180)}`));

  const watch = frameWatch();
  document.addEventListener('visibilitychange', () => {
    watch.visibility(performance.now());
    record(document.visibilityState);
  });
  const tick = (at: number): void => {
    const stall = document.visibilityState === 'visible' ? watch.frame(at) : null;
    if (stall !== null) record('stall', `no frame for ${Math.round(stall)} ms on ${screenName(location.hash)}, ${canvasCount()} canvases`);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // Slow frames: Long Animation Frames where supported (newer Chrome), long tasks otherwise.
  if (typeof PerformanceObserver === 'undefined') return;
  const types = PerformanceObserver.supportedEntryTypes ?? [];
  const type = types.includes('long-animation-frame') ? 'long-animation-frame' : types.includes('longtask') ? 'longtask' : null;
  if (!type) return;
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration >= SLOW_FRAME_MS) record('slow', `${type === 'longtask' ? 'task' : 'frame'} ${Math.round(e.duration)} ms`);
      }
    }).observe({ type, buffered: false });
  } catch {
    // ignore
  }
}

/** A canvas lost (or got back) its drawing surface: the browser dropped its graphics memory. */
export function recordCanvas(kind: 'contextlost' | 'contextrestored', className: string): void {
  record(kind, className || 'canvas');
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
const clock = (t: number): string => {
  const d = new Date(t);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

/** The report a player copies: the device in a few lines, then the log, oldest first. */
export function diagnosticsReport(): string {
  const standalone = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  const lines = [
    'Critter Coop freeze report',
    `version ${__APP_VERSION__}${standalone ? ' (installed app)' : ' (browser tab)'}`,
    `device ${navigator.userAgent}`,
    `screen ${screen.width}x${screen.height} @${window.devicePixelRatio}x, window ${innerWidth}x${innerHeight}`,
    `now ${clock(Date.now())}, ${canvasCount()} canvases`,
    '',
    ...log.map((e) => `${clock(e.t)} ${e.kind}${e.detail ? ` ${e.detail}` : ''}`),
  ];
  return lines.join('\n');
}
