import { festivalFor, festivalNow } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { getHat } from '../../data';
import { drawHatIcon } from '../../render/hats';
import { NavBar } from '../components/NavBar';
import { PixelCanvas } from '../components/PixelCanvas';
import { countText, endsText, finishedText, nextText, prizeText, stepText, THIS_WEEKS } from '../festivalText';
import { now } from '../state';

/** This week's festival: its three steps with progress, the hat prize, and what comes next. */
export function FestivalScreen({ c }: { c: CoopState }) {
  const f = festivalNow(c, now());
  const hat = getHat(f.def.hat);
  const owned = c.hats?.includes(f.def.hat) === true;
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>{f.def.name}</h2>
          <p class="sub">
            {THIS_WEEKS} · {endsText(f.daysLeft)}
          </p>
        </div>
      </header>
      <section class="panel notch stack">
        <p>{f.def.blurb}</p>
        <ul class="festival-steps">
          {f.def.steps.map((s, i) => {
            const n = f.steps[i] ?? 0;
            return (
              <li key={i} class={n >= s.need ? 'festival-step done' : 'festival-step'}>
                <span>{s.text}</span>
                <span class="goal-state">{stepText(n, s.need)}</span>
              </li>
            );
          })}
        </ul>
        {hat && (
          <p class="festival-prize">
            <PixelCanvas width={12} height={12} label="" class="hat-icon" draw={(ctx) => drawHatIcon(ctx, hat.id, 0, 0, 1)} />
            <span>{prizeText(hat.name, owned)}</span>
          </p>
        )}
        {f.done && <p class="festival-done">{finishedText(f.def.name)}</p>}
      </section>
      <p class="hint">{nextText(festivalFor(f.week + 1).name)}</p>
      <p class="hint">{countText(c.tally?.festival ?? 0)}</p>
      <NavBar current="home" />
    </main>
  );
}
