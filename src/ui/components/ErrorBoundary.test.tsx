import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear, set } from 'idb-keyval';
import { resetSaveStore, saveStore } from '../../store/db';
import { ErrorBoundary } from './ErrorBoundary';

function Boom(): never {
  throw new Error('kaboom');
}

let blob: Blob | undefined;

beforeEach(async () => {
  vi.restoreAllMocks();
  resetSaveStore();
  await clear(saveStore());
  blob = undefined;
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    blob = b as Blob;
    return 'blob:x';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {}); // the boundary logs what it caught
});

afterEach(() => cleanup());

describe('ErrorBoundary', () => {
  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>All fine</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('All fine')).toBeTruthy();
  });

  it('shows Something went wrong with Reload and Download my save when a child throws', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download my save' })).toBeTruthy();
  });

  it('Download my save exports the stored value as it is, without checking it', async () => {
    await set('save', { schema: 1, junk: [1, 2] }, saveStore());
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Download my save' }));
    await waitFor(() => expect(blob).toBeTruthy());
    expect(JSON.parse(await blob!.text())).toEqual({ app: 'crittercoop', schema: 1, junk: [1, 2] });
    expect(await screen.findByText('Save downloaded.')).toBeTruthy();
  });

  it('says so when there is no save to download', async () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Download my save' }));
    expect(await screen.findByText('There is no saved coop on this device.')).toBeTruthy();
    expect(blob).toBeUndefined();
  });
});
