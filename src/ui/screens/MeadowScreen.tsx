import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { VISIT_BITS, meadowVisit, visitsToday } from '../../core/bondOps';
import type { VisitAction } from '../../core/bondOps';
import { coopCount, movePet } from '../../core/coop';
import type { CoopState, PetEntry } from '../../core/types';
import { TUNING, getSpecies } from '../../data';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { EventToast } from '../components/EventToast';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { SoundToggle } from '../components/SoundToggle';
import { PET_CANVASES, petBase } from '../layout';
import { now, runOp } from '../state';

const { w: W, h: H, ground: GROUND_Y } = PET_CANVASES.meadow;

const VISITS: { action: VisitAction; label: string; line: string; sound: 'love' | 'play' }[] = [
  { action: 'pat', label: 'Pat', line: '{name} leans into the pat.', sound: 'love' },
  { action: 'brush', label: 'Brush', line: '{name} shines like new.', sound: 'love' },
  { action: 'ball', label: 'Toss a ball', line: '{name} chases the ball.', sound: 'play' },
];

function MeadowPet({ entry, full, onBring }: { entry: PetEntry; full: boolean; onBring: (id: string) => void }) {
  const { pet } = entry;
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(pet, 'meadow');
    const size = spriteSize(pet, base);
    drawPetStill(ctx, entry, Math.round((W - size) / 2), GROUND_Y - size, base);
  };
  const [open, setOpen] = useState(false);
  // `n` counts visits, so focus moves to the line after each one, even when its text repeats.
  const [said, setSaid] = useState({ text: '', n: 0 });
  const saidRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // The visit button just used is now disabled, so focus moves to the line that says how it went.
    if (said.n > 0) saidRef.current?.focus();
  }, [said.n]);
  const seen = visitsToday(entry, now());
  const visit = async (v: (typeof VISITS)[number]): Promise<void> => {
    const r = await runOp((s, env) => meadowVisit(s, pet.id, v.action, env));
    if (!r.ok) {
      sfx.play('error');
      setSaid((s) => ({ text: "That didn't work. Try again.", n: s.n + 1 }));
      return;
    }
    sfx.play(v.sound);
    setSaid((s) => ({ text: v.line.replace('{name}', pet.name), n: s.n + 1 }));
  };
  return (
    <li class="meadow-pet panel notch">
      <PixelCanvas width={W} height={H} label={`${pet.name}, resting`} class="meadow-sprite" draw={draw} />
      <strong>{pet.name}</strong>
      <span class="sub">{species}</span>
      <PixelButton
        variant="plain"
        aria-expanded={open}
        aria-label={`Visit ${pet.name}`}
        onClick={() => {
          sfx.play('tap');
          setOpen(!open);
        }}
      >
        Visit
      </PixelButton>
      {open && (
        <div class="actions three" role="group" aria-label={`Visit ${pet.name}`}>
          {VISITS.map((v) => {
            const done = (seen & VISIT_BITS[v.action]) !== 0;
            return (
              <PixelButton key={v.action} variant="plain" disabled={done} onClick={() => void visit(v)}>
                {done ? `${v.label} \u00b7 done today` : v.label}
              </PixelButton>
            );
          })}
        </div>
      )}
      {/* Always rendered, so each line is announced when it is filled in. */}
      <p class={said.text ? 'hint' : 'visually-hidden'} role="status" aria-live="polite" tabIndex={-1} ref={saidRef}>
        {said.text}
      </p>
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
        <EventToast role="alert">{error}</EventToast>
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
