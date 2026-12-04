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

/** The parts of a Navigation API `navigate` event the log uses. */
export interface NavigateLike { navigationType: string; hashChange: boolean; destination: { url: string; sameDocument?: boolean } }

/**
 * One line for a navigation: its type, whether it changes the hash (`hash`), stays in the page without one (`same page`,
 * such as a tap on the link to the current screen) or loads a page, and where to, by screen
 * name only. A path other than / is shown as `path` without the path itself, which can hold a share code.
 */
export function describeNavigate(e: NavigateLike, origin: string): string {
  let dest = '?';
  try {
    const u = new URL(e.destination.url);
    dest = u.origin !== origin ? 'another site' : `${u.pathname === '/' ? '' : 'path '}${screenName(u.hash)}`;
  } catch {
    // keep '?'
  }
  const how = e.hashChange ? 'hash' : e.destination.sameDocument ? 'same page' : 'PAGE LOAD';
  return `${e.navigationType} ${how} to ${dest}`;
}

/** The parts of a Long Animation Frame entry the report uses (PerformanceLongAnimationFrameTiming). */
export interface FrameTiming {
  startTime: number;
  duration: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  blockingDuration?: number;
  scripts?: readonly { invoker?: string; duration: number }[];
}

/**
 * Where a slow frame's time went: `blocking` is time the page's own code held the main thread, `waited` is time from
 * the frame's start until the browser began rendering it, `render` the rendering itself (layout included), and the
 * longest script by what started it. A frame that is mostly `waited` with no blocking was held up by the browser's
 * drawing, not by the game.
 */
export function frameDetail(e: FrameTiming): string {
  const ms = (n: number): string => `${Math.round(n)} ms`;
  const parts = [`frame ${ms(e.duration)}`];
  if (e.blockingDuration !== undefined) parts.push(`blocking ${ms(e.blockingDuration)}`);
  if (e.renderStart) {
    parts.push(`waited ${ms(e.renderStart - e.startTime)}`, `render ${ms(e.startTime + e.duration - e.renderStart)}`);
    if (e.styleAndLayoutStart) parts.push(`layout ${ms(e.startTime + e.duration - e.styleAndLayoutStart)}`);
  } else {
    parts.push('no render');
  }
  const top = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration)[0];
  parts.push(top ? `${e.scripts!.length} scripts, longest ${ms(top.duration)} ${(top.invoker ?? '?').slice(0, 60)}` : 'no scripts');
  return parts.join(', ');
}

const PLAIN_KEY = 'crittercoop-plain-corners';

/** True when the player switched the notched corners off (Settings → Freeze report). Kept on this device only. */
export function plainCorners(): boolean {
  try {
    return localStorage.getItem(PLAIN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Put the plain-corners choice on the page: `<html class="plain-corners">` turns off every .notch clip. */
export function applyPlainCorners(on: boolean = plainCorners()): void {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('plain-corners', on);
}

/** Switch the notched corners off or back on, remember it on this device, and log it. */
export function setPlainCorners(on: boolean): void {
  try {
    if (on) localStorage.setItem(PLAIN_KEY, '1');
    else localStorage.removeItem(PLAIN_KEY);
  } catch {
    // ignore: it still applies until the app closes
  }
  applyPlainCorners(on);
  record('setting', `plain corners ${on ? 'on' : 'off'}`);
}

/** The phone's graphics chip, as WebGL reports it, or 'unknown'. The test context is released straight away. */
function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'unknown (no WebGL)';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name.slice(0, 120);
  } catch {
    return 'unknown';
  }
}

/** Start logging (once). Safe where the browser lacks any of the APIs used. */
export function startDiagnostics(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  record('start', `v${__APP_VERSION__} ${screenName(location.hash)}`);

  window.addEventListener('hashchange', () => record('screen', screenName(location.hash)));
  window.addEventListener('pageshow', (e) => record('pageshow', e.persisted ? 'from cache' : undefined));
  window.addEventListener('pagehide', (e) => record('pagehide', e.persisted ? 'to cache' : undefined));
  // Every navigation Chrome starts (Navigation API, Chrome 102+): a hash change is an in-page screen switch; anything
  // else is a full page load. A page load that starts and never finishes holds the screen (paint holding) until Back.
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('navigate', (e) => record('navigate', describeNavigate(e as unknown as NavigateLike, location.origin)));
  navigation?.addEventListener('navigateerror', (e) => record('navigateerror', String((e as ErrorEvent).message).slice(0, 120)));
  window.addEventListener('error', (e) => record('error', String(e.message).slice(0, 200)));
  window.addEventListener('unhandledrejection', (e) => record('error', `rejected: ${String(e.reason).slice(0, 180)}`));
  // Taps, to see whether input still arrives during a stall. Bottom-nav taps name their tab (fixed labels, nothing personal).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const nav = t?.closest('.navbar a');
    record('tap', nav ? `nav ${nav.textContent?.trim() ?? ''}` : (t?.tagName.toLowerCase() ?? '?'));
  }, { capture: true, passive: true });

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
        if (e.duration < SLOW_FRAME_MS) continue;
        record('slow', type === 'longtask' ? `task ${Math.round(e.duration)} ms` : frameDetail(e as unknown as FrameTiming));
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
    `gpu ${gpuName()}`,
    `plain corners ${plainCorners() ? 'on' : 'off'}`,
    `now ${clock(Date.now())}, ${canvasCount()} canvases`,
    '',
    ...log.map((e) => `${clock(e.t)} ${e.kind}${e.detail ? ` ${e.detail}` : ''}`),
  ];
  return lines.join('\n');
}
