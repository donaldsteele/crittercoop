import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_ENTRIES, STALL_MS, clearDiagnostics, diagnosticsReport, entries, frameWatch, record, recordCanvas, screenName } from './diagnostics';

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
