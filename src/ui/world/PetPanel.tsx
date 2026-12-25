import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { bondValue } from '../../core/bond';
import { petStatus } from '../../core/expeditionOps';
import { advance } from '../../core/needs';
import type { CoopState, PetEntry } from '../../core/types';
import { FETCH_MS, planFetch } from '../../world/fetch';
import { tileAt } from '../../world/grid';
import { ROAM_TILES, YARD_GRID } from '../../world/yard';
import { AwayPanel } from '../components/AwayPanel';
import { BondHearts } from '../components/BondHearts';
import { FoodPicker } from '../components/FoodPicker';
import { NeedsBars } from '../components/NeedsBars';
import { PixelButton } from '../components/PixelButton';
import { SpeechBubble } from '../components/SpeechBubble';
import { careSound, runCare, runTuck, useSpeech, type CareAction } from '../petCare';
import { navigate } from '../router';
import { now } from '../state';
import { MORE, TOSS, patText } from '../worldText';
import { WorldPanelFrame } from './WorldPanels';
import { fetching, keeper, petPose, startFetch, worldReduced } from './worldState';

const more = (id: string): void => {
  sfx.play('tap');
  navigate(`#/pet/${id}`);
};

/** Care for a home pet: its speech, needs and Bond, and Feed, Pat, Play, Toss a ball, Rest/Wake, Tuck in and More. */
function PetCare({ c, stored }: { c: CoopState; stored: PetEntry }) {
  const entry = advance(stored, now());
  const { pet, life } = entry;
  const id = pet.id;
  const { line, speak } = useSpeech(entry);
  const [picking, setPicking] = useState(false);
  // `n` counts tucks, so focus moves to the line after each one, even when its text repeats.
  const [tuckMsg, setTuckMsg] = useState<{ text: string; n: number } | null>(null);
  const tuckRef = useRef<HTMLParagraphElement>(null);
  // Tuck in hides itself once used, so focus moves to the line that says it worked.
  useEffect(() => {
    if (tuckMsg) tuckRef.current?.focus();
  }, [tuckMsg?.n]);
  const asleep = life.sleeping;
  const hasTreats = Object.values(c.treats ?? {}).some((n) => n > 0);

  const care = async (action: CareAction): Promise<void> => {
    const reaction = await runCare(id, action);
    if (!reaction) return;
    speak(reaction);
    sfx.play(careSound(action, reaction));
  };

  /**
   * The ball toss: the same care as the Play screen's (carePet 'ball'). Unless the pet is too tired or motion is
   * reduced, the pet runs for it in the yard; a toss during a fetch still counts, with no new run.
   */
  const toss = async (): Promise<void> => {
    const reaction = await runCare(id, 'ball');
    if (!reaction) return;
    speak(reaction);
    sfx.play(careSound('ball', reaction));
    const t = now();
    const live = fetching.peek();
    if (reaction === 'too-tired' || worldReduced(c) || (live && t < live.startAt + FETCH_MS)) return;
    const k = keeper.peek();
    startFetch(planFetch(YARD_GRID, ROAM_TILES, id, pet.seed, petPose(stored, t, false), k.pos, tileAt(k.pos), t, stored.life.sleeping));
  };

  const tuck = async (): Promise<void> => {
    if (!(await runTuck(id))) return;
    setTuckMsg((m) => ({ text: `${pet.name} snuggles in.`, n: (m?.n ?? 0) + 1 }));
  };

  const tuckLine = asleep && life.bond?.tucked && tuckMsg ? tuckMsg.text : '';
  return (
    <>
      <SpeechBubble name={pet.name} text={line.text} context={line.context} />
      <NeedsBars needs={life.needs} />
      <BondHearts value={bondValue(entry)} />
      <div class="actions world-care">
        <PixelButton
          disabled={asleep && !hasTreats}
          aria-expanded={picking}
          onClick={() => {
            sfx.play('tap');
            setPicking(!picking);
          }}
        >
          Feed
        </PixelButton>
        <PixelButton onClick={() => void care('pat')}>{patText(pet.name)}</PixelButton>
        <PixelButton
          disabled={asleep}
          onClick={() => {
            sfx.play('tap');
            navigate(`#/play/${id}`);
          }}
        >
          Play
        </PixelButton>
        <PixelButton disabled={asleep} onClick={() => void toss()}>
          {TOSS}
        </PixelButton>
        <PixelButton onClick={() => void care('rest')}>{asleep ? 'Wake' : 'Rest'}</PixelButton>
        <PixelButton variant="plain" onClick={() => more(id)}>
          {MORE}
        </PixelButton>
      </div>
      {asleep && !life.bond?.tucked && (
        <PixelButton variant="plain" onClick={() => void tuck()}>
          Tuck in
        </PixelButton>
      )}
      {/* Always rendered, so the line is announced when it is filled in. */}
      <p class={tuckLine ? 'hint' : 'visually-hidden'} role="status" aria-live="polite" tabIndex={-1} ref={tuckRef}>
        {tuckLine}
      </p>
      {picking && (!asleep || hasTreats) && (
        <FoodPicker
          inventory={c.inventory}
          treats={c.treats ?? {}}
          entry={entry}
          now={now()}
          asleep={asleep}
          onPick={(foodId) => {
            setPicking(false);
            void care(foodId);
          }}
          onTreat={(dishId) => {
            setPicking(false);
            void care({ treat: dishId });
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

/**
 * A coop pet's panel beside it in the world, titled with its name. A pet on a trip shows its trip and More only; a
 * pet that ran away (its chip is the note link) or is not in the coop opens none.
 */
export function PetPanel({ c, id, onClose }: { c: CoopState; id: string; onClose?: () => void }) {
  const stored = c.pets[id];
  if (!stored || stored.life.place !== 'coop' || petStatus(stored) === 'ran-away') return null;
  const { pet, life } = stored;
  return (
    <WorldPanelFrame title={pet.name} onClose={onClose}>
      {life.away ? (
        <>
          <AwayPanel petId={id} name={pet.name} trip={life.away} />
          <PixelButton variant="plain" onClick={() => more(id)}>
            {MORE}
          </PixelButton>
        </>
      ) : (
        <PetCare c={c} stored={stored} />
      )}
    </WorldPanelFrame>
  );
}
