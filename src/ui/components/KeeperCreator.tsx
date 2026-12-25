import { useId, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import type { KeeperLook } from '../../core/types';
import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, type KeeperOption } from '../../data';
import { KEEPER_BLOCKS, drawKeeper } from '../../render/keeperArt';
import { softDensity } from '../../render/soft/softKit';
import { comfortOf, readMedia } from '../comfort';
import { DONE, HAIRSTYLE, HAIR_COLOR, KEEPER_HEAD, KEEPER_HINT, LATER, SHIRT, SKIN } from '../keeperText';
import { coop } from '../state';
import { PixelButton } from './PixelButton';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

/**
 * The preview's block size: a 144 px keeper, in CSS px (.keeper-preview is 144 CSS px wide). Like the world's canvas, it
 * is backed at the screen's soft density, so the keeper's picture is shown 1:1, never scaled by the browser.
 */
const P = 6;
const SIZE = KEEPER_BLOCKS * P;
/** Walking in place: a step, stand, the other step, stand; one frame every STEP_MS. */
const STEPS: readonly (0 | 1 | 2)[] = [1, 0, 2, 0];
const STEP_MS = 220;

const GROUPS: readonly { key: keyof KeeperLook; label: string; options: readonly KeeperOption[] }[] = [
  { key: 'skin', label: SKIN, options: KEEPER_SKINS },
  { key: 'hair', label: HAIRSTYLE, options: KEEPER_HAIRSTYLES },
  { key: 'hairColor', label: HAIR_COLOR, options: KEEPER_HAIR_COLORS },
  { key: 'shirt', label: SHIRT, options: KEEPER_SHIRTS },
];

const NEXT: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** One option row as a radio group: a press or an arrow key picks; only the picked option is in the tab order. */
function Choice({ label, options, value, onPick }: { label: string; options: readonly KeeperOption[]; value: number; onPick: (i: number) => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const key = (e: KeyboardEvent, i: number): void => {
    const step = NEXT[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onPick(next);
    box.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  return (
    <div class="keeper-choice stack">
      <p id={id} class="keeper-choice-label">{label}</p>
      <div ref={box} role="radiogroup" aria-labelledby={id} class="keeper-options">
        {options.map((o, i) => (
          <PixelButton
            key={o.key}
            variant="plain"
            role="radio"
            aria-checked={i === value}
            tabIndex={i === value ? 0 : -1}
            onClick={() => onPick(i)}
            onKeyDown={(e) => key(e, i)}
          >
            {o.name}
          </PixelButton>
        ))}
      </div>
    </div>
  );
}

/**
 * "Make your keeper": a walking preview and the four option rows, then Done (and Later, when given). `heading` false
 * drops its own heading, for a frame already titled "Make your keeper" (the world's panel).
 */
export function KeeperCreator({ start, onDone, onLater, laterLabel, heading = true }: {
  start: KeeperLook;
  onDone: (l: KeeperLook) => void;
  onLater?: () => void;
  laterLabel?: string;
  heading?: boolean;
}) {
  const [look, setLook] = useState<KeeperLook>(start);
  const pick = (k: keyof KeeperLook) => (i: number): void => {
    sfx.play('tap');
    setLook((l) => ({ ...l, [k]: i }));
  };
  const density = softDensity();
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const still = prefersReducedMotion() || comfortOf(coop.peek()?.settings, readMedia()).slow;
    const frame = still ? 0 : STEPS[Math.floor(performance.now() / STEP_MS) % STEPS.length]!;
    drawKeeper(ctx, look, 0, 0, P, 'down', frame, density);
  };
  return (
    <div class="keeper-creator stack">
      {heading && <h3 class="keeper-head" tabIndex={-1}>{KEEPER_HEAD}</h3>}
      <PixelCanvas width={SIZE} height={SIZE} density={density} smooth label="Your keeper" class="keeper-preview" maxFps={30} draw={draw} />
      <p class="hint">{KEEPER_HINT}</p>
      {GROUPS.map((g) => (
        <Choice key={g.key} label={g.label} options={g.options} value={look[g.key]} onPick={pick(g.key)} />
      ))}
      <div class="actions">
        <PixelButton
          onClick={() => {
            sfx.play('tap');
            onDone(look);
          }}
        >
          {DONE}
        </PixelButton>
        {onLater && (
          <PixelButton
            variant="plain"
            onClick={() => {
              sfx.play('tap');
              onLater();
            }}
          >
            {laterLabel ?? LATER}
          </PixelButton>
        )}
      </div>
    </div>
  );
}
