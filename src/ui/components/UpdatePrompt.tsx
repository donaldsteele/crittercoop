import { updatedElsewhere, updateReady } from '../../platform/sw';
import { PixelButton } from './PixelButton';
import { UpdateButton } from './UpdateButton';

/** Shown when a new version is waiting, or another tab already switched to one. */
export function UpdatePrompt() {
  if (updatedElsewhere.value) {
    // Not an auto-reload: this tab may hold unsaved in-memory state. It has stopped saving (freezeForUpdate, main.tsx).
    return (
      <div class="banner notch" role="status">
        <p>Critter Coop was updated in another tab. Reload to keep playing.</p>
        <PixelButton onClick={() => location.reload()}>Reload</PixelButton>
      </div>
    );
  }
  if (!updateReady.value) return null;
  return (
    <div class="banner notch" role="status">
      <p>A new version of Critter Coop is ready.</p>
      <UpdateButton />
    </div>
  );
}
