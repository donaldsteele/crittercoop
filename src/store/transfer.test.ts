import { readFileSync } from 'node:fs';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { exportBackup, parseBackup } from './backup';
import type { SaveFile } from './save';
import { addFrame, assemble, base45Decode, base45Encode, makeFrames, received } from './transfer';
import type { Collect } from './transfer';

const enc = (s: string) => new TextEncoder().encode(s);
const m9 = JSON.parse(readFileSync('tests/fixtures/save.m9.json', 'utf8')) as SaveFile;
const m9Text = exportBackup(m9);
const FRAME = /^CCM1:[DN]:[0-9A-Z]{4}:\d+:\d+:[0-9A-F]{8}:[0-9A-Z $%*+\-./:]{1,600}$/;

afterEach(() => vi.unstubAllGlobals());

function feed(frames: string[]): Collect {
  let state: Collect = null;
  for (const f of frames) state = addFrame(state, f).state;
  return state;
}

describe('base45', () => {
  it('matches the RFC 9285 examples', () => {
    expect(base45Encode(enc('AB'))).toBe('BB8');
    expect(base45Encode(enc('Hello!!'))).toBe('%69 VD92EX0');
    expect(base45Encode(enc('base-45'))).toBe('UJCLQE7W581');
    expect(base45Encode(enc('ietf!'))).toBe('QED8WEX0');
    expect(new TextDecoder().decode(base45Decode('QED8WEX0'))).toBe('ietf!');
  });
  it('round-trips random bytes of every length', () => {
    for (let len = 0; len < 40; len++) {
      const b = new Uint8Array(len).map(() => Math.floor(Math.random() * 256));
      expect(base45Decode(base45Encode(b))).toEqual(b);
    }
  });
  it('throws on bad input', () => {
    expect(() => base45Decode('bb8')).toThrow();
    expect(() => base45Decode('BB8B')).toThrow();
    expect(() => base45Decode(':::')).toThrow();
    expect(() => base45Decode('GGW')).toThrow();
    expect(() => base45Decode('::')).toThrow();
  });
});

describe('frames', () => {
  it('makes numbered frames matching the pattern', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    expect(frames.length).toBeGreaterThan(0);
    frames.forEach((f, i) => {
      expect(f).toMatch(FRAME);
      expect(f.split(':').slice(2, 5)).toEqual(['ABCD', String(i + 1), String(frames.length)]);
    });
  });
  it('assembles in reverse, shuffled and with repeats', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    for (const order of [[...frames].reverse(), [...frames].sort(() => Math.random() - 0.5), [...frames, ...frames]]) {
      const state = feed(order);
      expect(received(state)).toEqual({ got: frames.length, of: frames.length });
      expect(await assemble(state)).toEqual({ ok: true, text: m9Text });
    }
  });
  it('reports statuses', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    expect(frames.length).toBeGreaterThan(1);
    expect(addFrame(null, 'hello')).toEqual({ state: null, status: 'ignored' });
    let r = addFrame(null, frames[0]!);
    expect(r.status).toBe('added');
    expect(addFrame(r.state, frames[0]!).status).toBe('repeat');
    const bad = frames[1]!.replace(':ABCD:', ':ABCD:').replace(/^(CCM1:[DN]:ABCD:)\d+/, '$1' + (frames.length + 1));
    const before = r.state;
    expect(addFrame(r.state, bad)).toEqual({ state: before, status: 'ignored' });
    r = addFrame(r.state, frames[1]!);
    expect(r.status).toBe('added');
    const other = frames[1]!.replace(':ABCD:', ':WXYZ:');
    const re = addFrame(r.state, other);
    expect(re.status).toBe('restart');
    expect(received(re.state)).toEqual({ got: 1, of: frames.length });
    expect(re.state!.sid).toBe('WXYZ');
    expect(re.state!.parts[0]).toBeUndefined();
    expect(await assemble(r.state)).toEqual({ ok: false, error: 'incomplete' });
    expect(received(null)).toEqual({ got: 0, of: 0 });
  });
  it('restarts when n, hash or z differ under the same sid', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    const s = addFrame(null, frames[0]!).state;
    const p = frames[1]!.split(':');
    p[5] = p[5] === '00000000' ? '00000001' : '00000000';
    expect(addFrame(s, p.join(':')).status).toBe('restart');
  });
  it('detects a changed data character', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    const f = frames[0]!;
    const i = f.lastIndexOf(':') + 1;
    const flipped = f.slice(0, i) + (f[i] === 'A' ? 'B' : 'A') + f.slice(i + 1);
    const state = feed([flipped, ...frames.slice(1)]);
    expect(await assemble(state)).toEqual({ ok: false, error: 'corrupt' });
  });
  it('assembles N frames when CompressionStream is missing, and non-ASCII text', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const text = JSON.stringify({ name: 'Pâté 🐔 ñ', pad: 'x'.repeat(3000) });
    const frames = await makeFrames(text, 'NNNN');
    expect(frames.every((f) => f.startsWith('CCM1:N:'))).toBe(true);
    vi.unstubAllGlobals();
    expect(await assemble(feed(frames))).toEqual({ ok: true, text });
  });
  it('splits at 300 characters', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    // N: raw bytes; 200 bytes -> exactly 300 chars, 201 -> 302 chars
    expect(await makeFrames('a'.repeat(200), 'AAAA')).toHaveLength(1);
    const two = await makeFrames('a'.repeat(201), 'AAAA');
    expect(two).toHaveLength(2);
    expect(two[0]!.split(':').slice(6).join(':')).toHaveLength(300);
    expect(await makeFrames('a'.repeat(199), 'AAAA')).toHaveLength(1);
  });
  it('falls back to N when deflate-raw is not supported', async () => {
    vi.stubGlobal(
      'CompressionStream',
      class {
        constructor(format: string) {
          if (format === 'deflate-raw') throw new TypeError('unsupported format');
        }
      },
    );
    const frames = await makeFrames(m9Text, 'NNNN');
    expect(frames.every((f) => f.startsWith('CCM1:N:'))).toBe(true);
    vi.unstubAllGlobals();
    expect(await assemble(feed(frames))).toEqual({ ok: true, text: m9Text });
  });
  it('says unsupported when the phone cannot inflate', async () => {
    const frames = await makeFrames(m9Text, 'ABCD');
    expect(frames[0]).toMatch(/^CCM1:D:/);
    for (const stub of [undefined, class { constructor() { throw new TypeError('unsupported format'); } }]) {
      vi.stubGlobal('DecompressionStream', stub);
      expect(await assemble(feed(frames))).toEqual({ ok: false, error: 'unsupported' });
    }
    vi.unstubAllGlobals();
  });
  it('still accepts the 600-character frames of the first release', async () => {
    const long = base45Encode(enc('y'.repeat(400)));
    expect(long).toHaveLength(600);
    const hash = (await makeFrames('y'.repeat(400), 'AAAA'))[0]!.split(':')[5]!;
    vi.stubGlobal('CompressionStream', undefined);
    const state = addFrame(null, `CCM1:N:AAAA:1:1:${hash}:${long}`);
    expect(state.status).toBe('added');
    vi.unstubAllGlobals();
    expect(await assemble(state.state)).toEqual({ ok: true, text: 'y'.repeat(400) });
  });
  it('generates a sid when none is given', async () => {
    const [f] = await makeFrames('{}');
    expect(f).toMatch(FRAME);
  });
  it('assembles the frozen m9 fixture', async () => {
    const frames = readFileSync('tests/fixtures/transfer.m9.txt', 'utf8').split('\n').filter(Boolean);
    const r = await assemble(feed(frames));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const parsed = parseBackup(r.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.save).toEqual(m9);
  });
  it('assembles the frozen N-mode fixture (300-character frames), and a changed character is corrupt', async () => {
    const frames = readFileSync('tests/fixtures/transfer-n.m9.txt', 'utf8').split('\n').filter(Boolean);
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.every((f) => f.startsWith('CCM1:N:TEST:'))).toBe(true);
    const r = await assemble(feed(frames));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const parsed = parseBackup(r.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.save).toEqual(m9);
    // One data character changed to another valid Base45 one: it still decodes, so only the hash check catches it.
    // Found by search: the first character swap that still decodes to valid UTF-8, so only the hash can catch it.
    const f = frames[0]!;
    const start = f.lastIndexOf(':') + 1;
    let state: Collect = null;
    for (let i = start; i < f.length && !state; i++) {
      const flipped = f.slice(0, i) + (f[i] === 'A' ? 'B' : 'A') + f.slice(i + 1);
      const tried = feed([flipped, ...frames.slice(1)]);
      try {
        const bytes = base45Decode(tried!.parts.join(''));
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (text !== m9Text) state = tried;
      } catch {
        /* not decodable: try the next character */
      }
    }
    expect(state).not.toBeNull();
    expect(await assemble(state)).toEqual({ ok: false, error: 'corrupt' });
  });
});

describe('decor over a transfer (v0.18.0)', () => {
  it('a transfer round-trip keeps decor, yard, decorUsed and a report decorId', async () => {
    const m17 = JSON.parse(readFileSync('tests/fixtures/save.m17.json', 'utf8')) as SaveFile;
    const save = JSON.parse(JSON.stringify(m17)) as SaveFile;
    save.coop.decor = { 4: 2, 6: 1, 12: 1 };
    save.coop.yard = { 0: 6, 2: 4, 3: 12 };
    save.coop.decorUsed = [4, 6, 12];
    save.coop.reports![0]!.loot.decorId = 4;
    const frames = await makeFrames(exportBackup(save), 'DECO');
    const r = await assemble(feed(frames));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const parsed = parseBackup(r.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.coop.decor).toEqual({ 4: 2, 6: 1, 12: 1 });
    expect(parsed.save.coop.yard).toEqual({ 0: 6, 2: 4, 3: 12 });
    expect(parsed.save.coop.decorUsed).toEqual([4, 6, 12]);
    expect(parsed.save.coop.reports![0]!.loot.decorId).toBe(4);
    expect(parsed.save).toEqual(save);
  });
});

describe('keeper over a transfer (v0.19.0)', () => {
  it('a transfer round-trip keeps keeper and keeperAsked', async () => {
    const save = JSON.parse(readFileSync('tests/fixtures/save.m17.json', 'utf8')) as SaveFile;
    save.coop.keeper = { skin: 3, hair: 1, hairColor: 2, shirt: 4 };
    save.coop.keeperAsked = 20811;
    const frames = await makeFrames(exportBackup(save), 'KEEP');
    const r = await assemble(feed(frames));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const parsed = parseBackup(r.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.coop.keeper).toEqual({ skin: 3, hair: 1, hairColor: 2, shirt: 4 });
    expect(parsed.save.coop.keeperAsked).toBe(20811);
    expect(parsed.save).toEqual(save);
  });
});
