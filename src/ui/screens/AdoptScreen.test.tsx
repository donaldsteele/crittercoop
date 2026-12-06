import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdoptScreen } from './AdoptScreen';

const fake = vi.hoisted(() => ({
  start: (): Promise<void> => Promise.resolve(),
  instances: [] as { onDecode: (r: { data: string }) => void; destroy: () => void }[],
}));

vi.mock('qr-scanner', async () => {
  const { vi: v } = await import('vitest');
  class FakeScanner {
    static hasCamera = v.fn(async () => true);
    start = v.fn(() => fake.start());
    stop = v.fn();
    destroy = v.fn();
    constructor(_video: HTMLVideoElement, public onDecode: (r: { data: string }) => void) {
      fake.instances.push(this);
    }
  }
  return { default: FakeScanner };
});

const CODE = 'AQCQ0gZ9A9xP02sjAAYBAAFjnlXICAIBBQ';

beforeEach(() => {
  fake.start = () => Promise.resolve();
  fake.instances.length = 0;
  location.hash = '#/adopt';
});

afterEach(cleanup);

describe('AdoptScreen', () => {
  it('shows the camera message and focuses the paste box when the camera is denied', async () => {
    fake.start = () => Promise.reject(new Error('NotAllowedError'));
    render(<AdoptScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    await waitFor(() => expect(screen.getByText('Camera not available. Paste the link instead.')).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByLabelText('Paste link'));
    expect(screen.getByRole('button', { name: 'Scan' })).toBeTruthy();
  });

  it('goes to the adopt link for a scanned code and destroys the scanner', async () => {
    render(<AdoptScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    await waitFor(() => expect(fake.instances).toHaveLength(1));
    fake.instances[0]!.onDecode({ data: `https://crittercoop.com/#/adopt/${CODE}` });
    await waitFor(() => expect(location.hash).toBe(`#/adopt/${CODE}`));
    await waitFor(() => expect(fake.instances[0]!.destroy).toHaveBeenCalledTimes(1));
  });

  it('goes to the adopt link for a pasted link', () => {
    render(<AdoptScreen />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: `see https://crittercoop.com/#/adopt/${CODE}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    expect(location.hash).toBe(`#/adopt/${CODE}`);
  });

  it('goes to the trophy route for a pasted trophy link', () => {
    render(<AdoptScreen />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/trophy/${CODE}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    expect(location.hash).toBe(`#/trophy/${CODE}`);
  });

  it('keeps a pasted join link on adopt, where the Game night notice shows', () => {
    render(<AdoptScreen />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/join/${CODE}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    expect(location.hash).toBe(`#/adopt/${CODE}`);
  });

  it("says so when the pasted text isn't a link", () => {
    render(<AdoptScreen />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    expect(screen.getByText("That doesn't look like a Critter Coop link.")).toBeTruthy();
    expect(location.hash).toBe('#/adopt');
  });
});
