import { festivalNow } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { FestivalDetails } from '../components/FestivalDetails';
import { NavBar } from '../components/NavBar';
import { endsText, THIS_WEEKS } from '../festivalText';
import { now } from '../state';

/** This week's festival, as a screen: its name and days left over FestivalDetails. */
export function FestivalScreen({ c }: { c: CoopState }) {
  const f = festivalNow(c, now());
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
      <FestivalDetails c={c} />
      <NavBar current="home" />
    </main>
  );
}
