import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sw from '../../platform/sw';
import { UpdatePrompt } from './UpdatePrompt';

afterEach(() => {
  sw.updateReady.value = false;
  sw.updatedElsewhere.value = false;
  vi.restoreAllMocks();
});

describe('UpdatePrompt', () => {
  it('renders nothing until an update is waiting', () => {
    const { container } = render(<UpdatePrompt />);
    expect(container.textContent).toBe('');
  });

  it('offers Update when a version is ready', () => {
    sw.updateReady.value = true;
    render(<UpdatePrompt />);
    expect(screen.getByText('A new version of Critter Coop is ready.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
  });

  it('says so when offline instead of reloading', async () => {
    sw.updateReady.value = true;
    vi.spyOn(sw, 'applyUpdate').mockResolvedValue('offline');
    render(<UpdatePrompt />);
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(screen.getByText("You're offline. Connect once to update.")).toBeTruthy());
  });

  it('offers a manual Reload when another tab updated', () => {
    sw.updatedElsewhere.value = true;
    render(<UpdatePrompt />);
    expect(screen.getByText('Critter Coop was updated in another tab. Reload to keep playing.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});
