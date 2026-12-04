import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_ENTRIES, STALL_MS, clearDiagnostics, describeNavigate, diagnosticsReport, entries, frameDetail, frameWatch, plainCorners, record, recordCanvas, screenName,
  setPlainCorners,
} from './diagnostics';

beforeEach(() => clearDiagnostics());

describe('screenName', () => {
  it('keeps only the screen, never the ids or codes after it', () => {
    expect(screenName('#/pet/0123456789ab')).toBe('pet');
    expect(screenName('#/adopt/SOMECODE-with-a-pet-name')).toBe('adopt');
    expect(screenName('#/meadow')).toBe('meadow');
    expect(screenName('#/journal/family/abc')).toBe('journal');
  });

  it('calls an empty or odd hash home', () => {
    expect(screenName('')).toBe('home');
    expect(screenName('#/')).toBe('home');
    expect(screenName('#/%23weird')).toBe('home');
  });
});

describe('frameWatch', () => {
  it('reports a visible gap of STALL_MS or more as a stall', () => {
    const w = frameWatch();
    expect(w.frame(1000)).toBeNull(); // the first frame has nothing to compare with
    expect(w.frame(1016)).toBeNull();
    expect(w.frame(1016 + STALL_MS - 1)).toBeNull();
    expect(w.frame(5000)).toBe(5000 - (1016 + STALL_MS - 1));
  });

  it('ignores a gap the page spent hidden', () => {
    const w = frameWatch();
    w.frame(1000);
    w.visibility(1500); // hidden, then shown again, inside the gap
    expect(w.frame(9000)).toBeNull();
    expect(w.frame(9016)).toBeNull();
    expect(w.frame(9016 + STALL_MS)).toBe(STALL_MS); // a later stall still counts
  });
});

describe('the log', () => {
  it('keeps the newest MAX_ENTRIES and survives a restart in localStorage', () => {
    for (let i = 0; i < MAX_ENTRIES + 10; i++) record('screen', `s${i}`, i);
    expect(entries()).toHaveLength(MAX_ENTRIES);
    expect(entries()[0]).toEqual({ t: 10, kind: 'screen', detail: 's10' });
    const stored = JSON.parse(localStorage.getItem('crittercoop-diag')!) as unknown[];
    expect(stored).toHaveLength(MAX_ENTRIES);
  });

  it('logs a dropped canvas by its class', () => {
    recordCanvas('contextlost', 'pixel-canvas scene notch');
    recordCanvas('contextrestored', '');
    expect(entries().map((e) => `${e.kind} ${e.detail}`)).toEqual(['contextlost pixel-canvas scene notch', 'contextrestored canvas']);
  });

  it('the report starts with the version and device, then lists entries oldest first', () => {
    record('screen', 'meadow', new Date(2026, 11, 3, 9, 5, 7, 42).getTime());
    record('stall', 'no frame for 4200 ms on home, 1 canvases', new Date(2026, 11, 3, 9, 5, 9, 0).getTime());
    const lines = diagnosticsReport().split('\n');
    expect(lines[0]).toBe('Critter Coop freeze report');
    expect(lines[1]).toMatch(/^version \S+ \((installed app|browser tab)\)$/);
    expect(lines[2]).toBe(`device ${navigator.userAgent}`);
    expect(lines.slice(-2)).toEqual(['12-03 09:05:07.042 screen meadow', '12-03 09:05:09.000 stall no frame for 4200 ms on home, 1 canvases']);
  });
});

describe('frameDetail', () => {
  it('splits a frame held up by the browser: long wait, no blocking, short render', () => {
    expect(frameDetail({ startTime: 1000, duration: 9105, renderStart: 10095, styleAndLayoutStart: 10098, blockingDuration: 0, scripts: [] }))
      .toBe('frame 9105 ms, blocking 0 ms, waited 9095 ms, render 10 ms, layout 7 ms, no scripts');
  });

  it('names the longest script of a frame the code held up', () => {
    const e = { startTime: 0, duration: 900, renderStart: 880, blockingDuration: 800, scripts: [{ invoker: 'FrameRequestCallback', duration: 30 }, { invoker: 'Window.onhashchange', duration: 850 }] };
    expect(frameDetail(e)).toBe('frame 900 ms, blocking 800 ms, waited 880 ms, render 20 ms, 2 scripts, longest 850 ms Window.onhashchange');
  });

  it('says so when the frame never rendered', () => {
    expect(frameDetail({ startTime: 0, duration: 300, renderStart: 0 })).toBe('frame 300 ms, no render, no scripts');
  });
});

describe('plain corners', () => {
  it('is off by default, and switching it puts a class on the page, remembers it and logs it', () => {
    setPlainCorners(false);
    clearDiagnostics();
    expect(plainCorners()).toBe(false);
    setPlainCorners(true);
    expect(plainCorners()).toBe(true);
    expect(document.documentElement.classList.contains('plain-corners')).toBe(true);
    expect(diagnosticsReport()).toContain('plain corners on');
    setPlainCorners(false);
    expect(document.documentElement.classList.contains('plain-corners')).toBe(false);
    expect(entries().map((e) => e.detail)).toEqual(['plain corners on', 'plain corners off']);
  });
});

describe('describeNavigate', () => {
  const O = 'https://crittercoop.com';
  it('marks an in-page screen switch as hash and a full load as PAGE LOAD', () => {
    expect(describeNavigate({ navigationType: 'push', hashChange: true, destination: { url: O + '/#/meadow' } }, O)).toBe('push hash to meadow');
    expect(describeNavigate({ navigationType: 'push', hashChange: false, destination: { url: O + '/#/' } }, O)).toBe('push PAGE LOAD to home');
    expect(describeNavigate({ navigationType: 'reload', hashChange: false, destination: { url: O + '/' } }, O)).toBe('reload PAGE LOAD to home');
  });

  it('marks a same-document navigation without a hash change as same page', () => {
    expect(describeNavigate({ navigationType: 'replace', hashChange: false, destination: { url: O + '/#/adopt', sameDocument: true } }, O)).toBe('replace same page to adopt');
  });

  it('never logs a path or another site\'s address', () => {
    expect(describeNavigate({ navigationType: 'push', hashChange: false, destination: { url: O + '/%23/adopt/SECRETCODE' } }, O)).toBe('push PAGE LOAD to path home');
    expect(describeNavigate({ navigationType: 'push', hashChange: false, destination: { url: 'https://example.com/x' } }, O)).toBe('push PAGE LOAD to another site');
  });
});
