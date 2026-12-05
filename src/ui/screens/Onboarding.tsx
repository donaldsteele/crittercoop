import { useEffect, useState } from 'preact/hooks';
import { renamePet } from '../../core/coop';
import { COOP_NAME_MAX, PET_NAME_MAX, sanitizeName, sanitizeTyping } from '../../core/names';
import type { Egg, PetEntry } from '../../core/types';
import { getSpecies } from '../../data';
import { drawEgg, drawPet, spriteSize } from '../../render/petRenderer';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas, prefersReducedMotion } from '../components/PixelCanvas';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { navigate } from '../router';
import { takePendingAdopt, takePendingSpar } from '../sharing';
import { coop, createCoop, lastEvents, now, onboarding, runOp, runTick } from '../state';

const SCALE = 4; // the egg
const SPRITE = 16;
/** The new pet is shown on the preview canvas, as a pet arriving by link is. */
const { w: PET_W, h: PET_H } = PET_CANVASES.preview;

/** Sets the field to its sanitised text even when that equals the current state, so rejected keys never show. */
function cleanInput(e: Event, max: number): string {
  const el = e.currentTarget as HTMLInputElement;
  const clean = sanitizeTyping(el.value, max);
  if (el.value !== clean) el.value = clean;
  return clean;
}

/** m:ss until an egg hatches. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function NameStep() {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const name = sanitizeName(draft, COOP_NAME_MAX);
  const start = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (!name || busy) return;
    setBusy(true);
    const r = await createCoop(name);
    if (!r.ok) setBusy(false);
  };
  return (
    <form class="stack" onSubmit={start}>
      <label class="stack" for="coop-name">
        Name your coop
      </label>
      <input
        id="coop-name"
        class="pixel-input notch"
        value={draft}
        maxLength={COOP_NAME_MAX}
        autocomplete="off"
        onInput={(e) => setDraft(cleanInput(e, COOP_NAME_MAX))}
      />
      <PixelButton type="submit" disabled={!name || busy}>
        Start
      </PixelButton>
    </form>
  );
}

function EggStep({ egg }: { egg: Egg }) {
  const [t, setT] = useState(now);
  const hatchAt = egg.hatchAt ?? t;
  useEffect(() => {
    const timer = setInterval(() => {
      const n = now();
      setT(n);
      if (n >= hatchAt) void runTick();
    }, 1000);
    return () => clearInterval(timer);
  }, [hatchAt]);
  const species = getSpecies(egg.speciesId)?.name ?? 'critter';
  return (
    <div class="stack center">
      <PixelCanvas
        width={SPRITE * SCALE}
        height={SPRITE * SCALE}
        label={`A ${species} egg`}
        class="wobble"
        draw={(ctx) => drawEgg(ctx, egg, 0, 0, SCALE, now())}
      />
      <p>Your first egg is getting cosy.</p>
      <p class="big">Hatches in {countdown(hatchAt - t)}</p>
    </div>
  );
}

function GreetStep({ entry }: { entry: PetEntry }) {
  const [draft, setDraft] = useState(entry.pet.name);
  const name = sanitizeName(draft, PET_NAME_MAX);
  const shown = name || entry.pet.name;
  const finish = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (!name) return;
    if (name !== entry.pet.name) await runOp((c) => renamePet(c, entry.pet.id, name));
    lastEvents.value = []; // the greeting already announced the hatch; no Coop toast for it
    onboarding.value = false;
    // Opened from an adopt or spar link: go back to it.
    const adoptCode = takePendingAdopt();
    const sparCode = takePendingSpar();
    navigate(adoptCode ? `#/adopt/${adoptCode}` : sparCode ? `#/spar/${sparCode}` : `#/pet/${entry.pet.id}`);
  };
  return (
    <form class="stack center" onSubmit={finish}>
      <PixelCanvas
        width={PET_W}
        height={PET_H}
        label={shown}
        class="preview-sprite"
        draw={(ctx) => {
          const base = petBase(entry.pet, 'preview');
          const size = spriteSize(entry.pet, base);
          drawPet(ctx, entry, Math.round((PET_W - size) / 2), feetY('preview') - size, base, now(), prefersReducedMotion());
        }}
      />
      <h2>Say hi to {shown}!</h2>
      <label for="pet-name">Name</label>
      <input
        id="pet-name"
        class="pixel-input notch"
        value={draft}
        maxLength={PET_NAME_MAX}
        autocomplete="off"
        onInput={(e) => setDraft(cleanInput(e, PET_NAME_MAX))}
      />
      <PixelButton type="submit" disabled={!name}>
        Continue
      </PixelButton>
    </form>
  );
}

/** First run: name the coop, wait for the starter egg, greet (and maybe rename) the first pet. */
export function Onboarding() {
  const c = coop.value;
  const first = c ? Object.values(c.pets)[0] : undefined;
  const egg = c?.eggs[0];
  return (
    <main class="screen">
      <h1 class="title">Critter Coop</h1>
      {!c ? (
        <>
          <NameStep />
          <section class="stack">
            <h2>Moving from another phone?</h2>
            <PixelButton variant="plain" onClick={() => navigate('#/move/receive')}>
              Move a coop here
            </PixelButton>
          </section>
        </>
      ) : first ? <GreetStep entry={first} /> : egg ? <EggStep egg={egg} /> : null}
    </main>
  );
}
