import { sfx } from '../../audio/sfx';
import { feedAll } from '../../core/feedAll';
import { REACTION_SOUNDS } from '../careSounds';
import { PixelButton } from '../components/PixelButton';
import { showTab } from '../router';
import { runOp } from '../state';
import { BACKPACK, FEED_ALL, FEED_NONE, PETS, PLACES, feedAllText } from '../worldText';
import { panel, worldStatus } from './worldState';

/** The bar under the yard, always above every panel: Feed all, Pets, Places and Backpack. */
export function WorldBar() {
  const feed = async (): Promise<void> => {
    const r = await runOp((s, env) => feedAll(s, env));
    if (!r.ok) return;
    const n = r.fed.length;
    worldStatus.value = n > 0 ? feedAllText(n) : FEED_NONE;
    sfx.play(n > 0 ? REACTION_SOUNDS.yum : 'error');
  };
  const list = (kind: 'pets' | 'places') => (): void => {
    sfx.play('tap');
    panel.value = { kind };
  };
  const backpack = (): void => {
    sfx.play('tap');
    showTab('#/backpack');
  };
  return (
    <nav class="world-bar navbar" aria-label="Yard">
      <PixelButton onClick={() => void feed()}>{FEED_ALL}</PixelButton>
      <PixelButton variant="plain" onClick={list('pets')}>{PETS}</PixelButton>
      <PixelButton variant="plain" onClick={list('places')}>{PLACES}</PixelButton>
      <PixelButton variant="plain" onClick={backpack}>{BACKPACK}</PixelButton>
    </nav>
  );
}
