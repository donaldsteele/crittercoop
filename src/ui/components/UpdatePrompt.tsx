import { applyUpdate, updateReady } from '../../platform/sw';
import { PixelButton } from './PixelButton';

/** Shown when a new version is waiting. Update activates it and reloads. */
export function UpdatePrompt() {
  if (!updateReady.value) return null;
  return (
    <div class="banner notch" role="status">
      <p>A new version of Critter Coop is ready.</p>
      <PixelButton
        onClick={() => {
          void applyUpdate().then(() => location.reload());
        }}
      >
        Update
      </PixelButton>
    </div>
  );
}
