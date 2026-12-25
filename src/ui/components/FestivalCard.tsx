import { sfx } from '../../audio/sfx';
import { festivalNow, stepsDone } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { SEE_FESTIVAL, cardText } from '../festivalText';
import { tabTap } from './NavBar';

const STALL = '#/festival';
const toStall = tabTap(STALL);

/**
 * This week's festival on the noticeboard: its name, how many of the three steps are done, and a link to the details.
 * The link opens the Meadow's stall in memory, as the backpack's links do (no navigation, so no extra history entry for
 * Back to land on); a modified click keeps the link's own behavior.
 */
export function FestivalCard({ c, now }: { c: CoopState; now: number }) {
  const f = festivalNow(c, now);
  return (
    <section class="panel notch festival-card stack" aria-labelledby="festival-heading">
      <h3 id="festival-heading">{cardText(f.def.name, stepsDone(f.steps, f.def), f.done)}</h3>
      <p class="hint">{f.def.blurb}</p>
      <a
        href={STALL}
        class="pixel-btn notch plain"
        onClick={(e) => {
          sfx.play('tap');
          toStall(e);
        }}
      >
        {SEE_FESTIVAL}
      </a>
    </section>
  );
}
