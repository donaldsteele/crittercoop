import { signal } from '@preact/signals';
import { storage } from '../state';
import { Banner } from './Banner';
import { CorruptSaveBanner } from './SaveRescue';
import { UpdatePrompt } from './UpdatePrompt';

export const UNAVAILABLE = "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets.";

/**
 * True while the world is on screen: it shows these banners itself, at its top over the yard, since its full-screen
 * box would otherwise paint over the App's.
 */
export const bannersInWorld = signal(false);

/** The app-wide warnings: a new version (or another tab's), storage that can't be written, a save that can't be read. */
export function AppBanners() {
  return (
    <div class="app-banners">
      <UpdatePrompt />
      {storage.value === 'unavailable' && <Banner>{UNAVAILABLE}</Banner>}
      {storage.value === 'corrupt' && <CorruptSaveBanner />}
    </div>
  );
}
