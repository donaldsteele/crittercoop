import type { JSX } from 'preact';
import { sfx } from '../../audio/sfx';
import { finishCook, finishGather, missingFor } from '../../core/kitchen';
import { seasonNow } from '../../core/season';
import { kitchenBestOf, kitchenMedal } from '../../core/medals';
import { newSession } from '../../core/games/common';
import type { CoopState } from '../../core/types';
import { DISHES, FOODS, KITCHEN_GAMES, KITCHEN_TUNING, getDish, seasonOfFood } from '../../data';
import type { GatherKey } from '../../data';
import { MedalBadge } from '../components/MedalBadge';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { BerryPatchGame } from '../games/BerryPatchGame';
import { ForageGame } from '../games/ForageGame';
import { KitchenShell } from '../games/KitchenShell';
import type { KitchenViewProps } from '../games/KitchenShell';
import { PondGame } from '../games/PondGame';
import { StirGame } from '../games/StirGame';
import { inSeasonText } from '../seasonText';
import { cookedText, foundText, kitchenErrorText, missingText } from '../kitchenText';
import { BEST_SCORES_HEADING, bestLines, bestText, medalCountText } from '../playText';
import { navigate } from '../router';
import { gameEnv, now, runOp } from '../state';

const VIEWS: Record<GatherKey | 'stir', (v: KitchenViewProps) => JSX.Element> = {
  'berry-patch': (v) => <BerryPatchGame {...v} />,
  pond: (v) => <PondGame {...v} />,
  forage: (v) => <ForageGame {...v} />,
  stir: (v) => <StirGame {...v} />,
};
const gameName = (key: string): string => KITCHEN_GAMES.find((g) => g.key === key)?.name ?? 'Kitchen';
const GATHER = KITCHEN_GAMES.filter((g) => g.key !== 'stir');
const KITCHEN_KEYS = KITCHEN_GAMES.map((g) => g.key);
const INGREDIENT_FOODS = FOODS.filter((f) => !f.basic);

const leave = (): void => navigate('#/kitchen');

/** `#/kitchen`: the stash, the three gathering games, the Cookbook and the treats on hand. */
export function KitchenScreen({ c }: { c: CoopState }) {
  const treats = DISHES.filter((d) => (c.treats?.[d.id] ?? 0) > 0);
  const season = seasonNow(c.settings, now());
  // The classic foods, plus each seasonal food that is held or in season now.
  const stash = INGREDIENT_FOODS.filter((f) => !seasonOfFood(f.id) || (c.inventory[f.id] ?? 0) > 0 || f.id === season.food);
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Kitchen</h2>
      </header>
      <section class="panel notch kitchen-stash" aria-labelledby="kitchen-stash-head">
        <h3 id="kitchen-stash-head">Stash</h3>
        <ul class="kitchen-stash-list" aria-label="Stash">
          {stash.map((f) => (
            <li key={f.id}>
              {f.name} {c.inventory[f.id] ?? 0}
            </li>
          ))}
        </ul>
        <p class="hint">{inSeasonText(FOODS.find((f) => f.id === season.food)?.name ?? season.name)}</p>
      </section>
      <div class="actions kitchen-gather">
        {GATHER.map((g) => (
          <a key={g.key} href={`#/kitchen/${g.key}`} class="pixel-btn notch" onClick={() => sfx.play('tap')}>
            {g.name}
          </a>
        ))}
      </div>
      <section class="panel notch" aria-labelledby="kitchen-bests-head">
        <h3 id="kitchen-bests-head">{BEST_SCORES_HEADING}</h3>
        <p class="hint medal-count">
          {medalCountText(KITCHEN_KEYS.filter((k) => kitchenMedal(c, k) !== 'none').length, KITCHEN_KEYS.length)}
        </p>
        <ul class="kitchen-bests">
          {KITCHEN_GAMES.map((g) => (
            <li key={g.key}>
              {g.name}
              {kitchenBestOf(c, g.key) > 0 && (
                <>
                  {' '}
                  {bestText(kitchenBestOf(c, g.key))} <MedalBadge medal={kitchenMedal(c, g.key)} />
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section class="panel notch" aria-labelledby="kitchen-book-head">
        <h3 id="kitchen-book-head">Cookbook</h3>
        <ul class="kitchen-book">
          {DISHES.map((d) => {
            const missing = missingFor(c, d.id);
            const blocked = Object.keys(missing).length > 0;
            const why = `kitchen-why-${d.id}`;
            return (
              <li key={d.id} class="kitchen-dish">
                <div>
                  <strong>{d.name}</strong>
                  <p class="hint">
                    {Object.entries(d.ingredients)
                      .map(([id, n]) => `${n} ${FOODS.find((f) => f.id === Number(id))?.name ?? ''}`)
                      .join(', ')}
                  </p>
                  {blocked && (
                    <p class="hint" id={why}>
                      {missingText(missing)}
                    </p>
                  )}
                </div>
                <PixelButton
                  disabled={blocked}
                  aria-label={`Cook ${d.name}`}
                  aria-describedby={blocked ? why : undefined}
                  onClick={() => {
                    sfx.play('tap');
                    navigate(`#/kitchen/cook/${d.id}`);
                  }}
                >
                  Cook
                </PixelButton>
              </li>
            );
          })}
        </ul>
      </section>
      <section class="panel notch" aria-labelledby="kitchen-treats-head">
        <h3 id="kitchen-treats-head">Treats on hand</h3>
        {treats.length === 0 ? (
          <p class="hint">No treats yet. Cook one from the Cookbook.</p>
        ) : (
          <ul class="kitchen-treats">
            {treats.map((d) => (
              <li key={d.id}>
                {d.name} ×{c.treats![d.id]}
              </li>
            ))}
          </ul>
        )}
      </section>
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
