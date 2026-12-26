import { useEffect, useRef } from 'preact/hooks';
import type { FamilyNode } from '../../core/journal';
import type { CoopState, PetEntry } from '../../core/types';
import { getSpecies } from '../../data';
import { drawPetStill, drawSilhouette, drawSpeciesStill, spriteSize } from '../../render/petRenderer';
import {
  ALL_TREES, GRANDPARENTS, PARENTS, UNKNOWN_SPECIES, UNKNOWN_TEXT, WILD_TEXT, YOURS, familyHeading, parentsOfText,
} from '../journalText';
import { fitBase } from '../layout';
import { StillCanvas } from './StillCanvas';

type KnownNode = FamilyNode & { kind: 'known' };

/**
 * Every family sprite stands in a 48×48 box, shown at 1 CSS px per canvas px: 16 art px at base 3. Its canvas is a
 * StillCanvas, with room round the box for the art's reach at up to BASE canvas px per art px (a fitted pet is drawn
 * at up to BASE too: it fills at most the box).
 */
const ART = 48;
const BASE = 3;

/** Your pet's still sprite, as large as fits in the box at (x, y), centred on its floor. */
function drawPetFitted(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number): void {
  const base = fitBase(entry.pet, BASE, ART);
  if (base === 0) return;
  const size = spriteSize(entry.pet, base);
  drawPetStill(ctx, entry, x + Math.round((ART - size) / 2), y + ART - size, base, { hat: false }); // a box-sized still: no room for a hat
}

/** A pet's still sprite. Decorative: the name beside it says who it is. */
export function PetStill({ entry }: { entry: PetEntry }) {
  return <StillCanvas box={ART} px={BASE} css={1} label="" class="family-art" draw={(ctx, x, y) => drawPetFitted(ctx, entry, x, y)} />;
}

export const speciesNameOf = (speciesId: number): string => getSpecies(speciesId)?.name ?? UNKNOWN_SPECIES;

/** A node's art: your pet as it looks now, a known species' form 1 baby, or the egg silhouette for anything else. */
function NodeArt({ c, node }: { c: CoopState; node: FamilyNode }) {
  const entry = node.kind === 'known' && node.petId !== undefined ? c.pets[node.petId] : undefined;
  if (entry) return <PetStill entry={entry} />;
  const known = node.kind === 'known' && getSpecies(node.speciesId) !== undefined;
  const draw = (ctx: CanvasRenderingContext2D, x: number, y: number): void => {
    if (known) drawSpeciesStill(ctx, node.speciesId, 'baby', x, y, BASE);
    else drawSilhouette(ctx, 'egg', x, y, BASE);
  };
  return <StillCanvas box={ART} px={BASE} css={1} label="" class="family-art" draw={draw} />;
}

/** One ancestor. A known node other than the root links to its own tree; an unknown one is a "?" egg. */
function NodeCard({ c, node, isRoot = false }: { c: CoopState; node: FamilyNode; isRoot?: boolean }) {
  if (node.kind === 'unknown') {
    return (
      <div class="family-card unknown notch" role="img" aria-label={UNKNOWN_TEXT}>
        <NodeArt c={c} node={node} />
        <span class="family-card-name">?</span>
      </div>
    );
  }
  const species = speciesNameOf(node.speciesId);
  const label = `${node.name}, ${species}`;
  const body = (
    <>
      <NodeArt c={c} node={node} />
      <span class="family-card-name">{node.name}</span>
      <span class="family-card-species">{species}</span>
      {node.petId !== undefined && <span class="family-tag">{YOURS}</span>}
    </>
  );
  if (isRoot) {
    return (
      <div class="family-card root notch" role="group" aria-label={label}>
        {body}
      </div>
    );
  }
  return (
    <a class="family-card notch" href={`#/journal/family/${node.shortId}`} aria-label={label}>
      {body}
    </a>
  );
}

function CardRow({ c, nodes, ...aria }: { c: CoopState; nodes: FamilyNode[]; 'aria-label'?: string; 'aria-labelledby'?: string }) {
  return (
    <ul class="family-row" {...aria}>
      {nodes.map((n, i) => (
        // A hand-edited lineage can name one parent twice, so the position is the key.
        <li key={i}>
          <NodeCard c={c} node={n} />
        </li>
      ))}
    </ul>
  );
}

/**
 * A pet's family: the pet, its parents, and its grandparents grouped under each parent. Tapping a known ancestor
 * re-roots the tree on it.
 */
export function FamilyTree({ c, root }: { c: CoopState; root: KnownNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  // A re-rooted tree replaces the tapped link, so focus moves to the new heading.
  useEffect(() => head.current?.focus(), [root.shortId]);
  const parents = root.parents ?? [];
  const known = parents.filter((p): p is KnownNode => p.kind === 'known');
  const hasGrandparents = known.some((p) => !p.wild && (p.parents?.length ?? 0) > 0);
  return (
    <section class="family-tree" aria-labelledby="family-head">
      <h3 id="family-head" ref={head} tabIndex={-1}>
        {familyHeading(root.name)}
      </h3>
      <NodeCard c={c} node={root} isRoot />
      {root.wild ? (
        <p class="hint">{WILD_TEXT}</p>
      ) : (
        <>
          <h4 id="family-parents">{PARENTS}</h4>
          <CardRow c={c} nodes={parents} aria-labelledby="family-parents" />
        </>
      )}
      {hasGrandparents && (
        <>
          <h4>{GRANDPARENTS}</h4>
          <ul class="family-groups">
            {known.map((p, i) => (
              <li key={i} class="family-group">
                <p class="family-group-name">{p.name}</p>
                {p.wild ? <p class="hint">{WILD_TEXT}</p> : <CardRow c={c} nodes={p.parents ?? []} aria-label={parentsOfText(p.name)} />}
              </li>
            ))}
          </ul>
        </>
      )}
      <a class="pixel-btn notch plain" href="#/journal/family">
        {ALL_TREES}
      </a>
    </section>
  );
}
