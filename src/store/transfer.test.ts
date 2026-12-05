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
  it('splits at 600 characters', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    // N: raw bytes; 400 bytes -> exactly 600 chars, 401 -> 602 chars
    expect(await makeFrames('a'.repeat(400), 'AAAA')).toHaveLength(1);
    const two = await makeFrames('a'.repeat(401), 'AAAA');
    expect(two).toHaveLength(2);
    expect(two[0]!.split(':').slice(6).join(':')).toHaveLength(600);
    expect(await makeFrames('a'.repeat(399), 'AAAA')).toHaveLength(1);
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
    if (parsed.ok) expect(parsed.save.coop).toEqual(m9.coop);
    expect(r.text).toBe(m9Text);
  });
});
