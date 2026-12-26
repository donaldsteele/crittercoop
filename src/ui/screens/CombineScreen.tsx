import { useEffect, useRef, useState } from 'preact/hooks';
import { KitchenLink } from '../components/KitchenLink';
import { sfx } from '../../audio/sfx';
import { canCombine, combinePets, cooldownLeftMs, foundRecipeIds } from '../../core/combine';
import type { CombineResult } from '../../core/combine';
import type { CoopState, PetEntry, PetId } from '../../core/types';
import { RECIPES, TUNING, getSpecies } from '../../data';
import { drawEgg, drawPetStill, spriteSize } from '../../render/petRenderer';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { combineRefusalText, combineResultText, recipeCountText } from '../combineText';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { coop, now, runOp } from '../state';

const { w: W, h: H } = PET_CANVASES.preview;
/** The egg on the result card, drawn as onboarding draws the first egg. */
const EGG = 16 * 4;
const EGG_SCALE = 4;

type Phase =
  | { step: 'pick' }
  | { step: 'confirm'; partnerId: PetId }
  | { step: 'result'; partner: string; result: CombineResult };

/** Why `entry` can't combine right now, or null if it can. */
function whyNot(entry: PetEntry | undefined, t: number, name = ''): string | null {
  const check = canCombine(entry, t);
  return check.ok ? null : combineRefusalText(entry?.pet.name ?? name, check.reason, entry ? cooldownLeftMs(entry, t) : 0);
}

/** A pet's still sprite on the preview canvas. Decorative: the name beside it says who it is. */
function Still({ entry, class: cls }: { entry: PetEntry; class: string }) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(entry.pet, 'preview');
    const size = spriteSize(entry.pet, base);
    drawPetStill(ctx, entry, Math.round((W - size) / 2), feetY('preview') - size, base);
  };
  return (
    <span aria-hidden="true" class="still-wrap">
      <PixelCanvas soft width={W} height={H} label="" class={cls} draw={draw} />
    </span>
  );
}

const speciesName = (entry: PetEntry): string => getSpecies(entry.pet.genes.speciesId)?.name ?? 'Critter';

/** Every other pet, Coop first, then the Meadow; each says "Ready" or why it can't combine. */
function PartnerList({ c, self, onPick, focusId }: { c: CoopState; self: PetEntry; onPick: (id: PetId) => void; focusId: PetId | null }) {
  const t = now();
  const others = Object.values(c.pets).filter((e) => e.pet.id !== self.pet.id);
  const rows = [...others.filter((e) => e.life.place === 'coop'), ...others.filter((e) => e.life.place !== 'coop')].map((e) => ({
    entry: e,
    why: whyNot(e, t),
  }));
  const refs = useRef<Record<PetId, HTMLButtonElement | null>>({});
  useEffect(() => {
    if (focusId) refs.current[focusId]?.focus();
  }, [focusId]);
  return (
    <section class="panel notch stack" aria-labelledby="partner-head">
      <h3 id="partner-head">Pick a partner</h3>
      {rows.every((r) => r.why) && <p class="hint">No one is ready to combine with {self.pet.name} yet.</p>}
      {rows.length > 0 && (
        <ul class="partners" aria-label="Partners">
          {rows.map(({ entry, why }) => (
            <li key={entry.pet.id}>
              <button
                type="button"
                class="partner notch"
                ref={(el) => {
                  refs.current[entry.pet.id] = el;
                }}
                // Not `disabled`: a refused row stays in the Tab order, so its reason can be read.
                aria-disabled={why !== null ? 'true' : undefined}
                onClick={() => {
                  if (why !== null) return;
                  sfx.play('tap');
                  onPick(entry.pet.id);
                }}
              >
                <Still entry={entry} class="partner-sprite" />
                <span class="partner-info">
                  {/* The spaces keep the button's name readable: "Cinder Phoenix Ready". */}
                  <strong>{entry.pet.name}</strong>{' '}
                  <span class="sub">{speciesName(entry)}</span>{' '}
                  <span class={why ? 'partner-why' : 'partner-ready'}>{why ?? 'Ready'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Combine <a> and <b>?" with both sprites, Combine and Back. If the partner can't combine any more, says why. */
function ConfirmCard({ c, a, b, busy, error, onCombine, onBack }: {
  c: CoopState; a: PetEntry; b: PetEntry; busy: boolean; error: string | null; onCombine(): void; onBack(): void;
}) {
  const full = c.eggs.length >= TUNING.expEggCap;
  const partnerWhy = whyNot(b, now());
  const why = [partnerWhy && 'combine-partner-why', full && 'combine-full'].filter(Boolean).join(' ');
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <section class="panel notch stack combine-confirm" aria-labelledby="combine-confirm-head">
      <div class="combine-pair">
        <Still entry={a} class="combine-sprite" />
        <Still entry={b} class="combine-sprite" />
      </div>
      <h3 id="combine-confirm-head" ref={head} tabIndex={-1}>
        Combine {a.pet.name} and {b.pet.name}?
      </h3>
      {partnerWhy && (
        <p class="hint" id="combine-partner-why">
          {partnerWhy}
        </p>
      )}
      {full && (
        <p class="hint" id="combine-full">
          {combineRefusalText(a.pet.name, 'basket-full')}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div class="actions two">
        <PixelButton variant="plain" onClick={onBack}>
          Back
        </PixelButton>
        <PixelButton disabled={full || busy || partnerWhy !== null} aria-describedby={why || undefined} onClick={onCombine}>
          Combine
        </PixelButton>
      </div>
    </section>
  );
}

/** The egg, what it is (a secret recipe?) and where it went, the recipe count and the ways back. */
function ResultCard({ c, a, partner, result, count }: { c: CoopState; a: PetEntry; partner: string; result: CombineResult; count: string }) {
  const { title, lines } = combineResultText(a.pet.name, partner, result);
  const egg = c.eggs.find((e) => e.id === result.eggId);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <section class="panel notch combine-result" aria-labelledby="combine-result-head">
      {egg && (
        <PixelCanvas
          soft
          width={EGG}
          height={EGG}
          label="The new egg"
          class="wobble"
          draw={(ctx) => drawEgg(ctx, egg, 0, 0, EGG_SCALE, now())}
        />
      )}
      <div class="stack center">
        <h3 id="combine-result-head" ref={head} tabIndex={-1}>
          {title}
        </h3>
        <ul class="game-lines" role="status">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p class="sub">{count}</p>
      </div>
      <div class="combine-back">
        <a class="pixel-btn notch plain" href="#/">
          Back to the coop
        </a>
        <a class="pixel-btn notch" href={`#/pet/${a.pet.id}`}>
          Back to {a.pet.name}
        </a>
      </div>
    </section>
  );
}

/** Why this pet can't start a combine. `focus`: it was open and a tick blocked it, so the reason takes focus to be read. */
function Blocked({ reason, id, name, focus }: { reason: string; id: PetId; name: string; focus: boolean }) {
  const why = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) why.current?.focus();
  }, []);
  return (
    <>
      <p class="hint combine-blocked" ref={why} tabIndex={-1}>
        {reason}
      </p>
      <KitchenLink text={reason} />
      <a class="pixel-btn notch plain" href={`#/pet/${id}`}>
        Back to {name}
      </a>
    </>
  );
}

/** `#/combine/<id>`: pick a partner for this adult, confirm, and see the egg they made. */
export function CombineScreen({ c, id }: { c: CoopState; id: PetId }) {
  const self = c.pets[id];
  const [phase, setPhase] = useState<Phase>({ step: 'pick' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The partner last looked at: focus goes back to it when Back closes the confirm card.
  const [returnTo, setReturnTo] = useState<PetId | null>(null);
  // Whether this pet has been free to combine on this screen: if it gets blocked after that, the reason takes focus.
  const wasOpen = useRef(false);

  if (!self) {
    return (
      <main class="screen">
        <p>{combineRefusalText('', 'no-pet')}</p>
        <a class="pixel-btn notch plain" href="#/">
          Back to the coop
        </a>
        <NavBar current="combine" />
      </main>
    );
  }

  const name = self.pet.name;
  const count = recipeCountText(foundRecipeIds(c).length, RECIPES.length);
  const partner = phase.step === 'confirm' ? c.pets[phase.partnerId] : undefined;
  // After the combine, this pet is resting: the result stays up all the same.
  const blocked = phase.step !== 'result' ? whyNot(self, now()) : null;
  const focusBlocked = wasOpen.current;
  if (!blocked) wasOpen.current = true;

  const combine = async (bId: PetId): Promise<void> => {
    if (busy) return;
    setBusy(true);
    let r;
    try {
      r = await runOp((s, env) => combinePets(s, id, bId, env));
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      sfx.play('error');
      // Name whichever pet can't combine, checked in combinePets' order: this one first, then the partner.
      const t = now();
      const fresh = coop.value ?? c;
      const who = canCombine(fresh.pets[id], t).ok ? fresh.pets[bId] : fresh.pets[id];
      setError(combineRefusalText(who?.pet.name ?? name, r.error, who ? cooldownLeftMs(who, t) : 0));
      return;
    }
    sfx.play('combine');
    setError(null);
    setPhase({ step: 'result', partner: r.coop.pets[bId]?.pet.name ?? '', result: r });
  };

  let body;
  if (blocked) {
    body = <Blocked reason={blocked} id={id} name={name} focus={focusBlocked} />;
  } else if (phase.step === 'result') {
    body = <ResultCard c={c} a={self} partner={phase.partner} result={phase.result} count={count} />;
  } else if (phase.step === 'confirm' && partner) {
    body = (
      <ConfirmCard
        c={c}
        a={self}
        b={partner}
        busy={busy}
        error={error}
        onCombine={() => void combine(partner.pet.id)}
        onBack={() => {
          sfx.play('tap');
          setError(null);
          setReturnTo(partner.pet.id);
          setPhase({ step: 'pick' });
        }}
      />
    );
  } else {
    body = (
      <>
        <PartnerList
          c={c}
          self={self}
          focusId={returnTo}
          onPick={(bId) => {
            setError(null);
            setPhase({ step: 'confirm', partnerId: bId });
          }}
        />
        <a class="pixel-btn notch plain" href={`#/pet/${id}`}>
          Back to {name}
        </a>
      </>
    );
  }

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Combine {name}</h2>
          {phase.step !== 'result' && <p class="sub">{count}</p>}
        </div>
      </header>
      {body}
      <NavBar current="combine" />
    </main>
  );
}
