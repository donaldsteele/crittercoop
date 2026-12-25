import type { JSX } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { finishCook, finishGather, missingFor } from '../../core/kitchen';
import { newSession } from '../../core/games/common';
import type { CoopState } from '../../core/types';
import { KITCHEN_GAMES, KITCHEN_TUNING, getDish } from '../../data';
import type { GatherKey } from '../../data';
import { NavBar } from '../components/NavBar';
import { Cookbook, KitchenBests, KitchenStash, TreatsOnHand } from '../components/Pantry';
import { PixelButton } from '../components/PixelButton';
import { BerryPatchGame } from '../games/BerryPatchGame';
import { ForageGame } from '../games/ForageGame';
import { KitchenShell } from '../games/KitchenShell';
import type { KitchenViewProps } from '../games/KitchenShell';
import { PondGame } from '../games/PondGame';
import { StirGame } from '../games/StirGame';
import { cookedText, foundText, kitchenErrorText, missingText } from '../kitchenText';
import { bestLines } from '../playText';
import { navigate } from '../router';
import { gameEnv, runOp } from '../state';
import { kitchenExit } from '../kitchenReturn';

const VIEWS: Record<GatherKey | 'stir', (v: KitchenViewProps) => JSX.Element> = {
  'berry-patch': (v) => <BerryPatchGame {...v} />,
  pond: (v) => <PondGame {...v} />,
  forage: (v) => <ForageGame {...v} />,
  stir: (v) => <StirGame {...v} />,
};
const gameName = (key: string): string => KITCHEN_GAMES.find((g) => g.key === key)?.name ?? 'Kitchen';
const GATHER = KITCHEN_GAMES.filter((g) => g.key !== 'stir');

/** Back to where the game was opened from: the Kitchen, or the yard spot (its panel still open). */
const leave = (): void => navigate(kitchenExit.peek());

/** `#/kitchen`: the stash, the three gathering games, the Cookbook and the treats on hand. */
export function KitchenScreen({ c }: { c: CoopState }) {
  // Games opened from here come back here.
  useLayoutEffect(() => {
    kitchenExit.value = '#/kitchen';
  }, []);
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Kitchen</h2>
      </header>
      <KitchenStash c={c} />
      <div class="actions kitchen-gather">
        {GATHER.map((g) => (
          <a key={g.key} href={`#/kitchen/${g.key}`} class="pixel-btn notch" onClick={() => sfx.play('tap')}>
            {g.name}
          </a>
        ))}
      </div>
      <KitchenBests c={c} />
      <Cookbook c={c} />
      <TreatsOnHand c={c} />
      <NavBar current="kitchen" />
    </main>
  );
}

/** `#/kitchen/<gather key>`: a gathering round. Finishing adds what was found to the stash. */
export function GatherScreen({ game }: { game: GatherKey }) {
  const onFinish = async (score: number, seed: number): Promise<string[]> => {
    const { sessionId } = newSession(gameEnv());
    const r = await runOp((c) => finishGather(c, { sessionId, game, score }, seed, gameEnv().now()));
    sfx.play(r.ok ? 'win' : 'error');
    return r.ok ? [foundText(r.found), ...bestLines(r.best)] : [kitchenErrorText(r.error)];
  };
  return (
    <main class="screen">
      <KitchenShell game={game} title={gameName(game)} durationMs={KITCHEN_TUNING[game].durationMs} view={VIEWS[game]} onFinish={onFinish} onExit={leave} />
    </main>
  );
}

/** `#/kitchen/cook/<dishId>`: Stir to cook a dish. A dish that can't be cooked, when the route opens or before Play again, shows why instead of a round. */
export function CookScreen({ c, dishId }: { c: CoopState; dishId: number }) {
  const dish = getDish(dishId);
  if (!dish) {
    return (
      <main class="screen">
        <p>That dish isn't in the Cookbook.</p>
        <PixelButton variant="plain" onClick={leave}>
          Back
        </PixelButton>
      </main>
    );
  }
  /** Checked against the live Coop before every round: cooking uses ingredients up, so Play again may find them gone. */
  const blocked = (): string | null => {
    const missing = missingFor(c, dishId);
    return Object.keys(missing).length > 0 ? missingText(missing) : null;
  };
  const onFinish = async (score: number): Promise<string[]> => {
    const { sessionId } = newSession(gameEnv());
    const r = await runOp((s) => finishCook(s, dishId, { sessionId, game: 'stir', score }, gameEnv().now()));
    sfx.play(r.ok ? 'win' : 'error');
    return r.ok ? [cookedText(dish.name, r.made), ...bestLines(r.best)] : [kitchenErrorText(r.error)];
  };
  return (
    <main class="screen">
      <KitchenShell game="stir" title={`Stir: ${dish.name}`} durationMs={KITCHEN_TUNING.stir.durationMs} view={VIEWS.stir} onFinish={onFinish} onExit={leave} blocked={blocked} />
    </main>
  );
}
