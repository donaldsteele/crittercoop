import { useState } from 'preact/hooks';
import { downloadRawSave } from '../download';
import { PixelButton } from './PixelButton';

const RESULT_TEXT = {
  downloaded: 'Save downloaded.',
  empty: 'There is no saved coop on this device.',
  failed: "Couldn't download the save.",
} as const;

/** "Download my save": the stored save as it is, for a save that can't be read or an app that crashed. */
export function DownloadSaveButton({ variant = 'plain' }: { variant?: 'primary' | 'plain' }) {
  const [status, setStatus] = useState<string | null>(null);
  return (
    <>
      <PixelButton variant={variant} onClick={() => void downloadRawSave().then((r) => setStatus(RESULT_TEXT[r]))}>
        Download my save
      </PixelButton>
      {status && <p role="status">{status}</p>}
    </>
  );
}

/** Shown when the app crashed or could not start: reload, or rescue the save first. */
export function CrashScreen() {
  return (
    <main class="screen center stack">
      <h1 class="title">Critter Coop</h1>
      <p>Something went wrong.</p>
      <PixelButton onClick={() => location.reload()}>Reload</PixelButton>
      <DownloadSaveButton />
    </main>
  );
}

/** The stored save failed validation: nothing is written this session, and the save can be downloaded as it is. */
export function CorruptSaveBanner() {
  return (
    <div class="banner notch stack" role="status">
      <p>Your saved coop couldn't be read. Nothing has been changed.</p>
      <DownloadSaveButton />
    </div>
  );
}
