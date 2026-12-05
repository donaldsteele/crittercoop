import { useState } from 'preact/hooks';
import { installHint, installPrompt, installSnoozed, isStandalone, snoozeInstall } from '../../platform/install';
import { PixelButton } from './PixelButton';

const HINTS = {
  ios: 'Tap Share, then Add to Home Screen.',
  menu: 'Open your browser menu, then tap Install app or Add to Home screen.',
} as const;

/**
 * How to install the app, for a visitor who has not: the browser's own install prompt as a button where it offers one,
 * else the steps for this browser. Renders nothing in the installed app or where there is no way to install.
 * On the Coop screen it also says why and can be put away with "Not now" for a week; Settings always shows it.
 */
export function InstallCard({ where, now }: { where: 'coop' | 'settings'; now: number }) {
  const [hidden, setHidden] = useState(false);
  const prompt = installPrompt.value;
  const hint = prompt ? null : installHint();
  if (isStandalone() || (!prompt && !hint)) return null;
  const coop = where === 'coop';
  if (coop && (hidden || installSnoozed(now))) return null;
  return (
    <section class="panel notch stack install-card" aria-label="Install">
      <h3>{coop ? 'Install Critter Coop' : 'Install'}</h3>
      {coop && <p>Put it on your home screen. It opens like an app and plays with no signal.</p>}
      {prompt && (
        <PixelButton
          onClick={() => {
            void prompt.prompt().catch(() => {});
            installPrompt.value = null;
          }}
        >
          Install
        </PixelButton>
      )}
      {hint && <p>{HINTS[hint]}</p>}
      {coop && (
        <PixelButton
          variant="plain"
          onClick={() => {
            snoozeInstall(now);
            setHidden(true);
          }}
        >
          Not now
        </PixelButton>
      )}
    </section>
  );
}
