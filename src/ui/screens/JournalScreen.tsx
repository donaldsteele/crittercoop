import { useState } from 'preact/hooks';
import { discoveredSpeciesIds, familyTree, metCount, recipeRows, trinketGroups, trinketsFound } from '../../core/journal';
import { shortIdOf } from '../../core/generate';
import type { CoopState, PetEntry } from '../../core/types';
import { RECIPES, SPECIES, TRINKETS, getSpecies, getTrinketPerk, seasonOfTrinket } from '../../data';
import type { SpeciesDef } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { drawSilhouette, drawSpeciesEgg, drawSpeciesStill } from '../../render/petRenderer';
import { FamilyTree, PetStill, speciesNameOf } from '../components/FamilyTree';
import { TitlesTab } from '../components/TitlesTab';
import { NavBar } from '../components/NavBar';
import { PixelCanvas } from '../components/PixelCanvas';
import { StillCanvas } from '../components/StillCanvas';
import { recipeCountText } from '../combineText';
import {
  ALL_TREES, NOT_IN_JOURNAL, NO_PETS, YOUR_PETS, foundOnText, kindText, recipeRowText, speciesCountText, trinketCountText, trinketText,
} from '../journalText';
import { navigate } from '../router';
import { foundInText } from '../seasonText';
import type { JournalTab } from '../router';

const TABS: { tab: JournalTab; label: string; hash: string }[] = [
  { tab: 'species', label: 'Species', hash: '#/journal' },
  { tab: 'recipes', label: 'Recipes', hash: '#/journal/recipes' },
  { tab: 'trinkets', label: 'Trinkets', hash: '#/journal/trinkets' },
  { tab: 'family', label: 'Family', hash: '#/journal/family' },
  { tab: 'titles', label: 'Titles', hash: '#/journal/titles' },
];

/**
 * Art is drawn at 1 canvas px per art px; CSS shows it at 3 CSS px per art px (16 → 48, 24 → 72). A pet or silhouette
 * is a StillCanvas, with room round its box for the art's reach; an egg paints inside its box, so its canvas is the box.
 */
const ART = 16;
const ADULT_ART = 24;
const CSS_PX = 3;

function SpeciesDetails({ c, species }: { c: CoopState; species: SpeciesDef }) {
  const recipe = species.kind === 'hybrid' ? RECIPES.find((r) => r.hybrid === species.id) : undefined;
  const recipeFound = recipe !== undefined && c.recipes?.[recipe.id] !== undefined;
  return (
    <section class="journal-details panel notch" aria-label={`${species.name} details`}>
      <h3>{species.name}</h3>
      <p class="sub">{kindText(species.kind)}</p>
      <p>Met so far: {metCount(c, species.id)}</p>
      <div class="journal-stages">
        <PixelCanvas soft width={ART} height={ART} label={`${species.name} egg`} class="journal-art" draw={(ctx) => drawSpeciesEgg(ctx, species.id, 0, 0, 1)} />
        <StillCanvas box={ART} px={1} css={CSS_PX} label={`${species.name} baby`} class="journal-art" draw={(ctx, x, y) => drawSpeciesStill(ctx, species.id, 'baby', x, y, 1)} />
        <StillCanvas box={ADULT_ART} px={1} css={CSS_PX} label={`${species.name} adult`} class="journal-art" draw={(ctx, x, y) => drawSpeciesStill(ctx, species.id, 'adult', x, y, 1)} />
      </div>
      {recipe && (
        <p>
          {recipeFound ? `Recipe: ${getSpecies(recipe.a)?.name ?? '???'} + ${getSpecies(recipe.b)?.name ?? '???'}` : 'Recipe: still secret'}
        </p>
      )}
    </section>
  );
}

/** One grid of species tiles; the open species' details sit under it. */
function SpeciesGrid({ c, title, list, found, open, onToggle, hint }: {
  c: CoopState; title: string; list: readonly SpeciesDef[]; found: Set<number>; open: number | null;
  onToggle: (id: number) => void; hint?: string;
}) {
  const opened = list.find((s) => s.id === open);
  return (
    <>
      <h3>{title}</h3>
      {hint && <p class="hint">{hint}</p>}
      <ul class="journal-grid" aria-label={title}>
        {list.map((s) => (
          <li key={s.id}>
            {found.has(s.id) ? (
              <button type="button" class="journal-tile notch" aria-label={s.name} aria-expanded={open === s.id} onClick={() => onToggle(s.id)}>
                <StillCanvas box={ART} px={1} css={CSS_PX} label="" class="journal-art" draw={(ctx, x, y) => drawSpeciesStill(ctx, s.id, 'baby', x, y, 1)} />
                <span class="journal-tile-name">{s.name}</span>
              </button>
            ) : (
              <div class="journal-tile unknown notch" role="img" aria-label="Undiscovered species">
                <StillCanvas box={ART} px={1} css={CSS_PX} label="" class="journal-art" draw={(ctx, x, y) => drawSilhouette(ctx, s.id, x, y, 1)} />
                <span class="journal-tile-name">???</span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {opened && <SpeciesDetails c={c} species={opened} />}
    </>
  );
}

function SpeciesTab({ c }: { c: CoopState }) {
  const [open, setOpen] = useState<number | null>(null);
  const discovered = discoveredSpeciesIds(c);
  const found = new Set(discovered);
  const base = SPECIES.filter((s) => s.kind !== 'hybrid');
  const hybrids = SPECIES.filter((s) => s.kind === 'hybrid');
  const toggle = (id: number): void => setOpen((o) => (o === id ? null : id));
  const anyHybrid = hybrids.some((s) => found.has(s.id));
  return (
    <>
      <p class="sub">{speciesCountText(discovered.length, SPECIES.length)}</p>
      <SpeciesGrid c={c} title="Critters" list={base} found={found} open={open} onToggle={toggle} />
      <SpeciesGrid
        c={c}
        title="Hybrids"
        list={hybrids}
        found={found}
        open={open}
        onToggle={toggle}
        hint={anyHybrid ? undefined : 'Hybrids hatch from secret recipes. Try combining two adults.'}
      />
    </>
  );
}

function RecipesTab({ c }: { c: CoopState }) {
  const rows = recipeRows(c);
  return (
    <>
      <p class="sub">{recipeCountText(rows.filter((r) => r.foundAt !== undefined).length, RECIPES.length)}</p>
      <ul class="journal-recipes" aria-label="Secret recipes">
        {rows.map((row) => {
          const { hybrid } = row.recipe;
          return (
            <li key={row.recipe.id} class="journal-recipe notch">
              <StillCanvas
                box={ART}
                px={1}
                css={CSS_PX}
                label=""
                class="journal-art"
                draw={(ctx, x, y) => (row.hybridKnown ? drawSpeciesStill(ctx, hybrid, 'baby', x, y, 1) : drawSilhouette(ctx, hybrid, x, y, 1))}
              />
              <div>
                <p class="journal-recipe-text">{recipeRowText(row)}</p>
                {row.foundAt !== undefined && <p class="hint">{foundOnText(row.foundAt)}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function TrinketsTab({ c }: { c: CoopState }) {
  return (
    <>
      <p class="sub">{trinketCountText(trinketsFound(c), TRINKETS.length)}</p>
      {trinketGroups(c).map(({ place, rows }) => (
        <section key={place.id} class="journal-place notch">
          <h3>
            <PixelCanvas soft width={ART} height={ART} label="" class="journal-icon" draw={(ctx) => drawExpeditionIcon(ctx, place.key, 0, 0, 1)} />
            {place.name}
          </h3>
          <ul class="journal-trinkets">
            {rows.map((row) => (
              <li key={row.trinket.id} class={row.count > 0 ? undefined : 'unfound'}>
                {trinketText(row)}
                {row.count < 1 && seasonOfTrinket(row.trinket.id) && <span class="hint"> {foundInText(seasonOfTrinket(row.trinket.id)!)}</span>}
                {row.count > 0 && getTrinketPerk(row.trinket.id) && <span class="hint"> {getTrinketPerk(row.trinket.id)!.text}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Every pet, the Coop's first and then the Meadow's, each by name; each opens its family tree. */
function FamilyList({ c }: { c: CoopState }) {
  const rank = (e: PetEntry): number => (e.life.place === 'coop' ? 0 : 1);
  const pets = Object.values(c.pets).sort((a, b) => rank(a) - rank(b) || a.pet.name.localeCompare(b.pet.name));
  return (
    <>
      <h3 id="family-list-head">{YOUR_PETS}</h3>
      {pets.length === 0 ? (
        <p class="hint">{NO_PETS}</p>
      ) : (
        <ul class="family-list" aria-labelledby="family-list-head">
          {pets.map((e) => (
            <li key={e.pet.id}>
              <button type="button" class="family-pet notch" onClick={() => navigate(`#/journal/family/${shortIdOf(e.pet.id)}`)}>
                <PetStill entry={e} />
                <span class="family-pet-info">
                  {/* The space keeps the button's name readable: "Hoot Owl". */}
                  <strong class="family-pet-name">{e.pet.name}</strong>{' '}
                  <span class="sub">{speciesNameOf(e.pet.genes.speciesId)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The pet list, or with `focus` (a short ID) that pet's family tree. */
function FamilyTab({ c, focus }: { c: CoopState; focus?: string }) {
  if (focus === undefined) return <FamilyList c={c} />;
  const root = familyTree(c, focus);
  if (root?.kind !== 'known') {
    return (
      <>
        <p>{NOT_IN_JOURNAL}</p>
        <a class="pixel-btn notch plain" href="#/journal/family">
          {ALL_TREES}
        </a>
      </>
    );
  }
  return <FamilyTree c={c} root={root} />;
}

/** The Journal: species met, secret recipes, trinkets, family trees and titles. Opened from the Coop header. */
export function JournalScreen({ c, tab, focus }: { c: CoopState; tab: JournalTab; focus?: string }) {
  return (
    <main class="screen">
      <h2>Journal</h2>
      <nav class="journal-tabs" aria-label="Journal sections">
        {TABS.map((t) => (
          <a key={t.tab} href={t.hash} class="notch" aria-current={t.tab === tab ? 'page' : undefined}>
            {t.label}
          </a>
        ))}
      </nav>
      <div class="journal-body">
        {tab === 'species' && <SpeciesTab c={c} />}
        {tab === 'recipes' && <RecipesTab c={c} />}
        {tab === 'trinkets' && <TrinketsTab c={c} />}
        {tab === 'family' && <FamilyTab c={c} focus={focus} />}
        {tab === 'titles' && <TitlesTab c={c} />}
      </div>
      <NavBar current="journal" />
    </main>
  );
}
