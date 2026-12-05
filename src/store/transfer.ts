// Transfer format v1 (frozen once shipped): the backup text as a loop of QR frames, collected in any order.
// Frame: CCM1:<z>:<sid>:<i>:<n>:<hash>:<data>. z is D (deflate-raw) or N (raw UTF-8); the data is Base45 text.
// hash is hash32 of the whole backup text as 8 uppercase hex digits. Senders cut data into pieces of at most 300 characters (v0.11.0; the first release used 600, so receivers accept 1 to 600).
import { hash32 } from '../core/hash';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const FRAME_SIZE = 300;
const FRAME_RE = /^CCM1:([DN]):([0-9A-Z]{4}):(\d+):(\d+):([0-9A-F]{8}):([0-9A-Z $%*+\-./:]{1,600})$/;

export function base45Encode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const v = bytes[i]! * 256 + bytes[i + 1]!;
      out += ALPHABET[v % 45]! + ALPHABET[Math.floor(v / 45) % 45]! + ALPHABET[Math.floor(v / 2025)]!;
    } else {
      const v = bytes[i]!;
      out += ALPHABET[v % 45]! + ALPHABET[Math.floor(v / 45)]!;
    }
  }
  return out;
}

export function base45Decode(text: string): Uint8Array {
  if (text.length % 3 === 1) throw new Error('bad base45 length');
  const vals: number[] = [];
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('bad base45 character');
    vals.push(v);
  }
  const out: number[] = [];
  for (let i = 0; i < vals.length; i += 3) {
    if (i + 2 < vals.length) {
      const v = vals[i]! + vals[i + 1]! * 45 + vals[i + 2]! * 2025;
      if (v > 65535) throw new Error('bad base45 triple');
      out.push(v >> 8, v & 255);
    } else {
      const v = vals[i]! + vals[i + 1]! * 45;
      if (v > 255) throw new Error('bad base45 pair');
      out.push(v);
    }
  }
  return Uint8Array.from(out);
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as unknown as BufferSource).catch(() => undefined);
  void writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

const hashOf = (text: string): string => hash32(text).toString(16).toUpperCase().padStart(8, '0');

function newSid(): string {
  const r = crypto.getRandomValues(new Uint8Array(4));
  let s = '';
  for (const b of r) s += ALPHABET[b % 36]!;
  return s;
}

export async function makeFrames(backupText: string, sid: string = newSid()): Promise<string[]> {
  const raw = new TextEncoder().encode(backupText);
  // CompressionStream can exist without 'deflate-raw' (Chrome 80 to 102): any failure sends the text as it is.
  let z: 'D' | 'N' = 'N';
  let bytes: Uint8Array = raw;
  if (typeof CompressionStream !== 'undefined') {
    try {
      bytes = await pipe(raw, new CompressionStream('deflate-raw'));
      z = 'D';
    } catch {
      bytes = raw;
    }
  }
  const data = base45Encode(bytes);
  const n = Math.max(1, Math.ceil(data.length / FRAME_SIZE));
  const hash = hashOf(backupText);
  const frames: string[] = [];
  for (let i = 0; i < n; i++) {
    frames.push(`CCM1:${z}:${sid}:${i + 1}:${n}:${hash}:${data.slice(i * FRAME_SIZE, (i + 1) * FRAME_SIZE)}`);
  }
  return frames;
}

export type Collect = { sid: string; n: number; hash: string; z: 'D' | 'N'; parts: (string | undefined)[] } | null;
export type FrameStatus = 'ignored' | 'added' | 'repeat' | 'restart';

export function addFrame(state: Collect, frame: string): { state: Collect; status: FrameStatus } {
  const m = FRAME_RE.exec(frame);
  if (!m) return { state, status: 'ignored' };
  const z = m[1] as 'D' | 'N';
  const sid = m[2]!;
  const i = Number(m[3]);
  const n = Number(m[4]);
  const hash = m[5]!;
  const data = m[6]!;
  if (!Number.isSafeInteger(n) || n < 1 || n > 9999 || i < 1 || i > n) return { state, status: 'ignored' };
  const fresh = (): Collect => {
    const parts: (string | undefined)[] = new Array<string | undefined>(n).fill(undefined);
    parts[i - 1] = data;
    return { sid, n, hash, z, parts };
  };
  if (!state) return { state: fresh(), status: 'added' };
  if (state.sid !== sid || state.n !== n || state.hash !== hash || state.z !== z) return { state: fresh(), status: 'restart' };
  if (state.parts[i - 1] !== undefined) return { state, status: 'repeat' };
  const parts = state.parts.slice();
  parts[i - 1] = data;
  return { state: { ...state, parts }, status: 'added' };
}

export function received(state: Collect): { got: number; of: number } {
  if (!state) return { got: 0, of: 0 };
  return { got: state.parts.filter((p) => p !== undefined).length, of: state.n };
}

export async function assemble(state: Collect): Promise<{ ok: true; text: string } | { ok: false; error: 'incomplete' | 'corrupt' | 'unsupported' }> {
  if (!state || state.parts.some((p) => p === undefined)) return { ok: false, error: 'incomplete' };
  let inflate: DecompressionStream | null = null;
  if (state.z === 'D') {
    try {
      inflate = new DecompressionStream('deflate-raw');
    } catch {
      return { ok: false, error: 'unsupported' };
    }
  }
  try {
    const bytes = base45Decode(state.parts.join(''));
    const raw = inflate ? await pipe(bytes, inflate) : bytes;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    if (hashOf(text) !== state.hash) return { ok: false, error: 'corrupt' };
    return { ok: true, text };
  } catch {
    return { ok: false, error: 'corrupt' };
  }
}
