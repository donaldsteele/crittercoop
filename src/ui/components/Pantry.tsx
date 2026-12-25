// The Kitchen's stash, best scores, Cookbook and treats on hand, shared by the Kitchen and the backpack's Pantry.
import { sfx } from '../../audio/sfx';
import { missingFor } from '../../core/kitchen';
import { kitchenBestOf, kitchenMedal } from '../../core/medals';
import { seasonNow } from '../../core/season';
import type { CoopState } from '../../core/types';
import { DISHES, FOODS, KITCHEN_GAMES, seasonOfFood } from '../../data';
import { kitchenExit } from '../kitchenReturn';
import { missingText } from '../kitchenText';
import { BEST_SCORES_HEADING, bestText, medalCountText } from '../playText';
import { navigate } from '../router';
import { inSeasonText } from '../seasonText';
import { now } from '../state';
import { MedalBadge } from './MedalBadge';
import { PixelButton } from './PixelButton';

const KITCHEN_KEYS = KITCHEN_GAMES.map((g) => g.key);
const INGREDIENT_FOODS = FOODS.filter((f) => !f.basic);

/** The stash: the classic foods, plus each seasonal food that is held or in season now. */
export function KitchenStash({ c }: { c: CoopState }) {
  const season = seasonNow(c.settings, now());
  const stash = INGREDIENT_FOODS.filter((f) => !seasonOfFood(f.id) || (c.inventory[f.id] ?? 0) > 0 || f.id === season.food);
  return (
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
  );
}

/** Each Kitchen game's best score and medal. */
export function KitchenBests({ c }: { c: CoopState }) {
  return (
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
  );
}

/**
 * Every dish, what it takes, and Cook (off, with why, while something is missing). Cook leaves to `exitTo` when it is
 * done (the yard, from the cooking pot), else to the Kitchen.
 */
export function Cookbook({ c, exitTo }: { c: CoopState; exitTo?: '#/' }) {
  return (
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
                  kitchenExit.value = exitTo ?? '#/kitchen';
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
  );
}

/** The cooked treats held. */
export function TreatsOnHand({ c }: { c: CoopState }) {
  const treats = DISHES.filter((d) => (c.treats?.[d.id] ?? 0) > 0);
  return (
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
  );
}
