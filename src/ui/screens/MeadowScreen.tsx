import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { coopCount, movePet } from '../../core/coop';
import type { CoopState, PetEntry } from '../../core/types';
import { TUNING, getSpecies } from '../../data';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { SoundToggle } from '../components/SoundToggle';
import { PET_CANVASES, petBase } from '../layout';
import { runOp } from '../state';

const { w: W, h: H, ground: GROUND_Y } = PET_CANVASES.meadow;

function MeadowPet({ entry, full, onBring }: { entry: PetEntry; full: boolean; onBring: (id: string) => void }) {
  const { pet } = entry;
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(pet, 'meadow');
    const size = spriteSize(pet, base);
    drawPetStill(ctx, entry, Math.round((W - size) / 2), GROUND_Y - size, base);
  };
  return (
    <li class="meadow-pet panel notch">
      <PixelCanvas width={W} height={H} label={`${pet.name}, resting`} class="meadow-sprite" draw={draw} />
      <strong>{pet.name}</strong>
      <span class="sub">{species}</span>
      <PixelButton variant="plain" disabled={full} aria-label={`Bring ${pet.name} to Coop`} onClick={() => onBring(pet.id)}>
        Bring to Coop
      </PixelButton>
    </li>
  );
}

/** Pets resting out of the coop. Time is frozen for them. */
export function MeadowScreen({ c }: { c: CoopState }) {
  const [error, setError] = useState<string | null>(null);
  const resting = Object.values(c.pets).filter((e) => e.life.place === 'meadow');
  const full = coopCount(c) >= TUNING.coopSlots;
  const bring = async (id: string): Promise<void> => {
    const r = await runOp((s, env) => movePet(s, id, 'coop', env));
    if (!r.ok) {
      sfx.play('error');
      setError(r.error === 'coop-full' ? `Your coop is full (${TUNING.coopSlots}/${TUNING.coopSlots})` : "That didn't work. Try again.");
      return;
    }
    setError(null);
    sfx.play('tap');
  };
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Meadow</h2>
          <p class="sub">{resting.length} resting</p>
        </div>
        <SoundToggle muted={c.settings.muted} />
      </header>
      {full && resting.length > 0 && <p class="hint">Your coop is full ({TUNING.coopSlots}/{TUNING.coopSlots})</p>}
      {error && !full && (
        <p class="toast notch" role="alert">
          {error}
        </p>
      )}
      {resting.length > 0 ? (
        <ul class="meadow-grid">
          {resting.map((e) => (
            <MeadowPet key={e.pet.id} entry={e} full={full} onBring={(id) => void bring(id)} />
          ))}
        </ul>
      ) : (
        <p class="hint">Nobody is resting in the Meadow. Pets you send here wait safely, and time stands still for them.</p>
      )}
      <NavBar current="meadow" />
    </main>
  );
}
