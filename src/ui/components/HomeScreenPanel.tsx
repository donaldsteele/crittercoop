import type { ComponentChildren } from 'preact';
import { useCopyLink } from '../sharing';
import { PixelButton } from './PixelButton';

/** No coop on iOS Safari: the home-screen app has its own storage, so point there first. `children` say what to tap. */
export function HomeScreenPanel({ link, onPlayHere, children }: { link: string; onPlayHere: () => void; children: ComponentChildren }) {
  const { ref: linkRef, status, copy } = useCopyLink<HTMLParagraphElement>(link);
  return (
    <section class="panel notch stack">
      <p>Critter Coop on your home screen keeps its own pets.</p>
      {children}
      <p class="share-link notch" ref={linkRef}>
        {link}
      </p>
      <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
      {status && <p role="status">{status}</p>}
      <PixelButton variant="plain" onClick={onPlayHere}>
        Or play here in Safari
      </PixelButton>
    </section>
  );
}
