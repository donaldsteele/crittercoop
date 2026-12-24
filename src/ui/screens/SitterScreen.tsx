import { sfx } from '../../audio/sfx';
import { yardPlacements } from '../../core/decor';
import { petStatus } from '../../core/expeditionOps';
import { endSitter } from '../../core/sitter';
import { seasonLook } from '../../core/season';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { Scene } from '../components/Scene';
import { navigate } from '../router';
import type { Route } from '../router';
import { PixelButton } from '../components/PixelButton';
import { now, runOp, showWelcome } from '../state';

/** "today" under a day, else "1 day" or "N days". */
export const awayText = (days: number): string => (days <= 0 ? 'today' : days === 1 ? 'for 1 day' : `for ${days} days`);

const noop = (): void => {};

/**
 * Shown in place of every screen except Settings while the pet sitter has the pets. An adopt, spar or trophy link in the
 * address waits behind it: "I'm back" leaves the route alone for those, and opens the Coop for any other.
 */
export function SitterScreen({ c, route }: { c: CoopState; route: Route }) {
  const since = c.sitter?.since ?? 0;
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const home = inCoop.filter((e) => petStatus(e) === 'home');
  const away = inCoop.filter((e) => e.life.away !== undefined).length;
  const back = async (): Promise<void> => {
    const r = await runOp(endSitter);
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    sfx.play('tap');
    showWelcome(`Welcome back! Your pets were looked after ${awayText(r.days)}.`);
    if (route.name !== 'adoptCode' && route.name !== 'sparCode' && route.name !== 'trophyCode') navigate('#/');
  };
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Pet sitter</h2>
          <p class="sub">{c.coopName}</p>
        </div>
      </header>
      <div class="panel notch scene-panel">
        <Scene pets={home.slice(0, TUNING.coopSlots)} eggs={c.eggs.filter((e) => e.incubating)} notes={[]} awayCount={away} season={seasonLook(c.settings, now())} decor={yardPlacements(c)} onPet={noop} onNote={noop} />
      </div>
      <section class="panel notch stack">
        <h3>Your pets are safe</h3>
        <p>The pet sitter has your pets since {new Date(since).toLocaleDateString()}.</p>
        <p class="hint">They won't get hungry, bored or tired until you're back.</p>
        <PixelButton onClick={() => void back()}>I'm back</PixelButton>
        <a href="#/settings" class="pixel-btn notch plain" onClick={() => sfx.play('tap')}>
          Settings
        </a>
      </section>
    </main>
  );
}
