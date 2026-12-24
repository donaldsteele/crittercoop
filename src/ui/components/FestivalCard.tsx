import { sfx } from '../../audio/sfx';
import { festivalNow, stepsDone } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { SEE_FESTIVAL, cardText } from '../festivalText';

/** This week's festival on the Coop screen: its name, how many of the three steps are done, and a link to the details. */
export function FestivalCard({ c, now }: { c: CoopState; now: number }) {
  const f = festivalNow(c, now);
  return (
    <section class="panel notch festival-card stack" aria-labelledby="festival-heading">
      <h3 id="festival-heading">{cardText(f.def.name, stepsDone(f.steps, f.def), f.done)}</h3>
      <p class="hint">{f.def.blurb}</p>
      <a href="#/festival" class="pixel-btn notch plain" onClick={() => sfx.play('tap')}>
        {SEE_FESTIVAL}
      </a>
    </section>
  );
}
