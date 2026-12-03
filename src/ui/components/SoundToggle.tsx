import { sfx } from '../../audio/sfx';
import { runOp } from '../state';
import { PixelButton } from './PixelButton';

/** Flips `settings.muted`; the label shows the current state. */
export function SoundToggle({ muted }: { muted: boolean }) {
  const toggle = (): void => {
    const next = !muted;
    sfx.setMuted(next);
    if (!next) sfx.play('tap');
    void runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, muted: next } } }));
  };
  return (
    <PixelButton variant="plain" class="sound-btn" onClick={toggle}>
      {muted ? 'Sound off' : 'Sound on'}
    </PixelButton>
  );
}
