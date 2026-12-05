import { cleanup, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QrScanner } from './QrScanner';

const fake = vi.hoisted(() => ({
  hasCamera: true,
  start: (): Promise<void> => new Promise(() => {}),
  instances: [] as { onDecode: (r: { data: string }) => void; start: () => Promise<void>; stop: () => void; destroy: () => void }[],
}));

vi.mock('qr-scanner', async () => {
  const { vi: v } = await import('vitest');
  class FakeScanner {
    static hasCamera = v.fn(async () => fake.hasCamera);
    start = v.fn(() => fake.start());
    stop = v.fn();
    destroy = v.fn();
    constructor(_video: HTMLVideoElement, public onDecode: (r: { data: string }) => void) {
      fake.instances.push(this);
    }
  }
  return { default: FakeScanner };
});

beforeEach(() => {
  fake.hasCamera = true;
  fake.start = () => new Promise(() => {}); // the camera permission prompt is still open
  fake.instances.length = 0;
});

afterEach(cleanup);

describe('QrScanner', () => {
  it('destroys the scanner when unmounted while start() is still pending', async () => {
    const onUnavailable = vi.fn();
    const { unmount } = render(<QrScanner onResult={vi.fn()} onUnavailable={onUnavailable} />);
    await waitFor(() => expect(fake.instances[0]?.start).toHaveBeenCalled());
    unmount();
    await waitFor(() => expect(fake.instances[0]!.destroy).toHaveBeenCalledTimes(1));
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it('stops at the first result, reports it, and destroys the scanner on unmount', async () => {
    fake.start = () => Promise.resolve();
    const onResult = vi.fn();
    const { unmount } = render(<QrScanner onResult={onResult} onUnavailable={vi.fn()} />);
    await waitFor(() => expect(fake.instances[0]?.start).toHaveBeenCalled());
    const scanner = fake.instances[0]!;
    scanner.onDecode({ data: 'https://crittercoop.com/#/adopt/abc' });
    expect(scanner.stop).toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith('https://crittercoop.com/#/adopt/abc');
    unmount();
    await waitFor(() => expect(scanner.destroy).toHaveBeenCalledTimes(1));
  });

  it('continuous: keeps scanning and reports each distinct code once in a row', async () => {
    fake.start = () => Promise.resolve();
    const onResult = vi.fn();
    render(<QrScanner continuous onResult={onResult} onUnavailable={vi.fn()} />);
    await waitFor(() => expect(fake.instances[0]?.start).toHaveBeenCalled());
    const scanner = fake.instances[0]!;
    for (const data of ['A', 'A', 'A', 'B', 'A']) scanner.onDecode({ data });
    expect(onResult.mock.calls.map((c) => c[0])).toEqual(['A', 'B', 'A']);
    expect(scanner.stop).not.toHaveBeenCalled();
  });

  it('reports a missing camera without creating a scanner', async () => {
    fake.hasCamera = false;
    const onUnavailable = vi.fn();
    render(<QrScanner onResult={vi.fn()} onUnavailable={onUnavailable} />);
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
    expect(fake.instances).toHaveLength(0);
  });

  it('reports a denied camera', async () => {
    fake.start = () => Promise.reject(new Error('NotAllowedError'));
    const onUnavailable = vi.fn();
    render(<QrScanner onResult={vi.fn()} onUnavailable={onUnavailable} />);
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
  });
});
