import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { EventToast } from '../components/EventToast';
import { DiaryList } from '../components/DiaryList';
import { KitchenLink } from '../components/KitchenLink';
import { sfx } from '../../audio/sfx';
import { canCombine, cooldownLeftMs } from '../../core/combine';
import { tuckIn } from '../../core/bondOps';
import { carePet, coopCount, feedPet, movePet, renamePet } from '../../core/coop';
import { feedTreat } from '../../core/kitchen';
import { canExplore, petStatus, unseenReports } from '../../core/expeditionOps';
import { growsUpInMs } from '../../core/growth';
import { hash32 } from '../../core/hash';
import { PET_NAME_MAX, sanitizeName, sanitizeTyping } from '../../core/names';
import { bondValue, tricksKnown } from '../../core/bond';
import { advance } from '../../core/needs';
import { createRng } from '../../core/rng';
import { canSpar } from '../../core/sparOps';
import { say, speechContextFor } from '../../core/speech';
import { seasonLook } from '../../core/season';
import type { SpeechContext } from '../../core/speech';
import type { CoopState, PetEntry } from '../../core/types';
import { LEAGUE_TIER_NAMES, TUNING, getSpecies } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { drawPet, drawsAdultArt, spriteSize } from '../../render/petRenderer';
import { GiftRow, TrickRow, useTricks } from '../components/BondExtras';
import { BondHearts } from '../components/BondHearts';
import { AwayPanel } from '../components/AwayPanel';
import { FoodPicker } from '../components/FoodPicker';
import { NavBar } from '../components/NavBar';
import { NeedsBars } from '../components/NeedsBars';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas, prefersReducedMotion } from '../components/PixelCanvas';
import { ReportCard } from '../components/ReportCard';
import { drawBackdrop } from '../components/Scene';
import { SoundToggle } from '../components/SoundToggle';
import { SpeechBubble } from '../components/SpeechBubble';
import { HatRow } from '../components/HatPicker';
import { WearingRow } from '../components/TrinketPicker';
import { TraitCard } from '../components/TraitCard';
import { REACTION_SOUNDS } from '../careSounds';
import { combineRefusalText } from '../combineText';
import { useEventToast } from '../eventToast';
import { growsUpText, stageName } from '../growthText';
import { PET_CANVASES, canvasBounds, feetY, petBase } from '../layout';
import { exploreRefusalText } from '../questText';
import { navigate } from '../router';
import { visibleDiary } from '../diaryText';
import { gameNightPetLine } from '../gameNightText';
import { refusalText } from '../sparText';
import { now, runOp } from '../state';

const SPEAK_EVERY_MS = 20_000;
const { w: W, h: H, ground: GROUND_Y, base: BASE } = PET_CANVASES.pet;

const SIZE_NAMES = { small: 'Small', normal: 'Normal', chonky: 'Chonky' } as const;

function NameHeader({ entry }: { entry: PetEntry }) {
  const { pet } = entry;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(pet.name);
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  if (editing) {
    const save = async (e: Event): Promise<void> => {
      e.preventDefault();
      const name = sanitizeName(draft, PET_NAME_MAX);
      if (name && name !== pet.name) await runOp((c) => renamePet(c, pet.id, name));
      setEditing(false);
    };
    return (
      <form class="rename" onSubmit={save}>
        <input
          class="pixel-input notch"
          aria-label="Pet name"
          value={draft}
          maxLength={PET_NAME_MAX}
          autocomplete="off"
          autofocus
          onInput={(e) => {
            const el = e.currentTarget;
            const clean = sanitizeTyping(el.value, PET_NAME_MAX);
            if (el.value !== clean) el.value = clean;
            setDraft(clean);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        />
        <PixelButton type="submit" disabled={!sanitizeName(draft, PET_NAME_MAX)}>
          Save
        </PixelButton>
      </form>
    );
  }
  return (
    <div>
      <button
        type="button"
        class="name-btn"
        aria-label={`Rename ${pet.name}`}
        onClick={() => {
          setDraft(pet.name);
          setEditing(true);
        }}
      >
        {pet.name}
      </button>
      <p class="sub">
        {species} · {SIZE_NAMES[pet.genes.size]} · {stageName(pet)}
      </p>
    </div>
  );
}

/** Speech: a greeting on open, reaction lines on care, and a mood line every 20 s after the last line. */
function useSpeech(entry: PetEntry) {
  const rng = useMemo(() => createRng(hash32('speech', entry.pet.seed, now())), [entry.pet.id]);
  const [line, setLine] = useState(() => ({ context: 'greet' as SpeechContext, text: say(entry.pet, 'greet', rng), n: 0 }));
  const latest = useRef(entry);
  latest.current = entry;
  const speak = (context: SpeechContext): void =>
    setLine((l) => ({ context, text: say(latest.current.pet, context, rng), n: l.n + 1 }));
  useEffect(() => {
    const timer = setInterval(() => speak(speechContextFor(advance(latest.current, now()))), SPEAK_EVERY_MS);
    return () => clearInterval(timer);
  }, [line.n]);
  return { line, speak };
}

function PetView({ c, stored }: { c: CoopState; stored: PetEntry }) {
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
  const inMeadow = life.place === 'meadow';
  const asleep = life.sleeping;
  const hasTreats = Object.values(c.treats ?? {}).some((n) => n > 0);
  const status = petStatus(stored);
  const ranAway = status === 'ran-away' || status === 'searching';
  /** Away on a trip, or gone: no care, no moving, no spar or quest. */
  const gone = status !== 'home';
  const latest = useRef(stored);
  latest.current = stored;
  const known = tricksKnown(bondValue(entry));
  const tricks = useTricks(pet.name, known);
  const atHome = status === 'home' && !inMeadow;

  const care = async (action: 'pat' | 'rest' | number | { treat: number }): Promise<void> => {
    const r = await runOp((s, env) =>
      typeof action === 'number'
        ? feedPet(s, id, action, env)
        : typeof action === 'object'
          ? feedTreat(s, id, action.treat, env)
          : carePet(s, id, action, env),
    );
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    speak(r.reaction);
    sfx.play(action === 'pat' && r.reaction === 'happy' ? 'love' : REACTION_SOUNDS[r.reaction]);
  };

  const tuck = async (): Promise<void> => {
    const r = await runOp((s, env) => tuckIn(s, id, env));
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    sfx.play('sleep');
    setTuckMsg((m) => ({ text: `${pet.name} snuggles in.`, n: (m?.n ?? 0) + 1 }));
  };

  const move = async (): Promise<void> => {
    const r = await runOp((s, env) => movePet(s, id, inMeadow ? 'coop' : 'meadow', env));
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    sfx.play('tap');
    if (!inMeadow) navigate('#/');
  };

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const t = now();
    const reduced = prefersReducedMotion();
    const e = latest.current;
    const base = petBase(e.pet, 'pet');
    const size = spriteSize(e.pet, base);
    drawBackdrop(ctx, W, H, GROUND_Y, BASE, t, reduced, undefined, seasonLook(c.settings, t));
    // An empty spot while the pet is out: the signpost for a trip, its note if it ran away.
    const s = petStatus(e);
    if (s === 'ran-away') drawExpeditionIcon(ctx, 'note', Math.round((W - 16 * BASE) / 2), GROUND_Y + BASE * 3 - 16 * BASE, BASE);
    else if (s !== 'home') drawExpeditionIcon(ctx, 'signpost', Math.round((W - 16 * BASE) / 2), GROUND_Y + BASE * 2 - 16 * BASE, BASE);
    else drawPet(ctx, e, Math.round((W - size) / 2), feetY('pet') - size, base, t, reduced, canvasBounds('pet'));
    // Which art was painted, for tests: an adult whose sheet failed to load is drawn as a baby.
    const art = s !== 'home' ? 'none' : drawsAdultArt(e.pet) ? 'adult' : 'baby';
    if (ctx.canvas.dataset.art !== art) ctx.canvas.dataset.art = art;
  };

  const coopFull = coopCount(c) >= TUNING.coopSlots;
  const spar = canSpar(c, id, now());
  const quest = canExplore(c, id, now());
  // In the Meadow, or for a pet that ran away, the line below the bars already says why.
  const quiet = inMeadow || status === 'ran-away';
  const sparWhy = !spar.ok && !quiet ? refusalText(pet.name, spar.reason) : null;
  const questText = !quest.ok && !quiet ? exploreRefusalText(pet.name, quest.reason) : null;
  // When both say the same thing (asleep, away), one line covers both buttons.
  const questWhy = questText !== sparWhy ? questText : null;
  const questDescribedBy = quest.ok ? undefined : questWhy ? 'quest-why' : 'spar-why';
  // Combine is for adults that are still yours; its reason is shown once, unless the lines above already say it.
  const showCombine = pet.stage === 'adult' && !ranAway;
  const combine = canCombine(stored, now());
  const combineText = combine.ok ? null : combineRefusalText(pet.name, combine.reason, cooldownLeftMs(stored, now()));
  const combineWhy = combineText && !quiet && combineText !== sparWhy && combineText !== questWhy ? combineText : null;
  const combineDescribedBy = combine.ok ? undefined : combineWhy ? 'combine-why' : combineText === questWhy ? 'quest-why' : 'spar-why';
  const report = unseenReports(c).find((r) => r.petId === id);
  const diaryRows = visibleDiary(life);
  const tuckLine = asleep && life.bond?.tucked && tuckMsg ? tuckMsg.text : '';
  // Coop time left for a baby at home; 0 means it grows on the next tick, so there is nothing to count down.
  const growsIn = life.place === 'coop' && !ranAway ? growsUpInMs(pet) : null;
  return (
    <>
      {report && <ReportCard key={report.id} report={report} />}
      <section class="pet-card panel notch">
        <header class="screen-head">
          <NameHeader key={pet.name} entry={entry} />
          <SoundToggle muted={c.settings.muted} />
        </header>
        <button
          type="button"
          class="pet-stage"
          aria-label={`Pat ${pet.name}`}
          disabled={inMeadow || gone}
          onClick={() => void care('pat')}
        >
          <span class={tricks.playing ? `pet-sprite trick-${tricks.playing}` : 'pet-sprite'} onAnimationEnd={(e) => e.target === e.currentTarget && tricks.end()}>
            <PixelCanvas width={W} height={H} label={pet.name} class="scene notch" draw={draw} />
          </span>
        </button>
        {life.away ? (
          <AwayPanel petId={id} name={pet.name} trip={life.away} />
        ) : (
          !ranAway && <SpeechBubble name={pet.name} text={line.text} context={line.context} />
        )}
        <NeedsBars needs={life.needs} />
        {!ranAway && <WearingRow c={c} entry={entry} away={!!life.away} />}
        {!ranAway && <HatRow c={c} entry={entry} />}
        <BondHearts value={bondValue(entry)} />
        <GiftRow entry={entry} show={atHome} />
        <TrickRow show={atHome && !asleep && known.length > 0} line={tricks.line} presses={tricks.presses} onPlay={tricks.play} />
        {growsIn ? <p class="hint">{growsUpText(growsIn)}</p> : null}
        {inMeadow && (
          <p class="hint" id="spar-why">
            {pet.name} is resting in the Meadow.
          </p>
        )}
        {status === 'ran-away' && (
          <p class="hint" id="spar-why">
            {pet.name} ran away. <a href={`#/note/${id}`}>Read the note</a>
          </p>
        )}
        <div class={ranAway ? 'actions' : 'actions five'}>
          <PixelButton
            disabled={inMeadow || (asleep && !hasTreats) || gone}
            aria-expanded={picking}
            onClick={() => {
              sfx.play('tap');
              setPicking(!picking);
            }}
          >
            Feed
          </PixelButton>
          <PixelButton
            disabled={inMeadow || asleep || gone}
            onClick={() => {
              sfx.play('tap');
              navigate(`#/play/${id}`);
            }}
          >
            Play
          </PixelButton>
          <PixelButton disabled={inMeadow || gone} onClick={() => void care('rest')}>
            {asleep ? 'Wake' : 'Rest'}
          </PixelButton>
          <PixelButton
            disabled={!quest.ok}
            aria-describedby={questDescribedBy}
            onClick={() => {
              sfx.play('tap');
              navigate(`#/quest/${id}`);
            }}
          >
            Quest
          </PixelButton>
          {!ranAway && <PixelButton onClick={() => navigate(`#/share/${id}`)}>Share</PixelButton>}
        </div>
        {asleep && !life.bond?.tucked && !inMeadow && !gone && (
          <PixelButton variant="plain" onClick={() => void tuck()}>
            Tuck in
          </PixelButton>
        )}
        {/* Always rendered, so the line is announced when it is filled in. */}
        <p class={tuckLine ? 'hint' : 'visually-hidden'} role="status" aria-live="polite" tabIndex={-1} ref={tuckRef}>
          {tuckLine}
        </p>
        {picking && (!asleep || hasTreats) && !inMeadow && !gone && (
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
        <PixelButton
          class="spar-btn"
          disabled={!spar.ok}
          aria-describedby={spar.ok ? undefined : 'spar-why'}
          onClick={() => {
            sfx.play('tap');
            navigate(`#/spar/pet/${id}`);
          }}
        >
          Spar
        </PixelButton>
        {showCombine && (
          <PixelButton
            class="spar-btn"
            disabled={!combine.ok}
            title={combineText ?? undefined}
            aria-describedby={combineDescribedBy}
            onClick={() => {
              sfx.play('tap');
              navigate(`#/combine/${id}`);
            }}
          >
            Combine
          </PixelButton>
        )}
        {sparWhy && (
          <p class="hint" id="spar-why">
            {sparWhy}
          </p>
        )}
        {questWhy && (
          <p class="hint" id="quest-why">
            {questWhy}
          </p>
        )}
        {showCombine && combineWhy && (
          <p class="hint" id="combine-why">
            {combineWhy}
          </p>
        )}
        <KitchenLink text={sparWhy ?? questWhy ?? (showCombine ? combineWhy : null)} />
        <PixelButton variant="plain" disabled={(inMeadow && coopFull) || gone} onClick={() => void move()}>
          {inMeadow ? (coopFull ? `Your coop is full (${TUNING.coopSlots}/${TUNING.coopSlots})` : 'To Coop') : 'To Meadow'}
        </PixelButton>
      </section>
      <TraitCard pet={pet} homeCoopId={c.coopId} ribbons={life.spar?.ribbons ?? 0} />
      {life.league && (
        <p class="hint">{life.league.champion ? 'League Champion' : `League: Tier ${life.league.tier} ${LEAGUE_TIER_NAMES[life.league.tier - 1] ?? ''}`}</p>
      )}
      {life.gameNight && <p class="hint">{gameNightPetLine(life.gameNight)}</p>}
      {diaryRows.length > 0 && (
        <section class="panel notch stack" aria-labelledby="diary-h">
          <h3 id="diary-h">Diary</h3>
          <DiaryList rows={diaryRows.slice(0, 5)} pet={pet} c={c} />
          <PixelButton variant="plain" onClick={() => navigate(`#/pet/${id}/diary`)}>
            Read the whole diary
          </PixelButton>
        </section>
      )}
      {!ranAway && <PixelButton onClick={() => navigate(`#/pet/${id}/postcard`)}>Make a postcard</PixelButton>}
    </>
  );
}

/** One pet: needs, care buttons, speech and its trait card, and a toast for new coop events (growing up, drift...). */
export function PetScreen({ c, id }: { c: CoopState; id: string }) {
  const stored = c.pets[id];
  const toast = useEventToast(c);
  return (
    <main class="screen">
      {toast && (
        <EventToast role="status">{toast}</EventToast>
      )}
      {stored ? (
        <PetView c={c} stored={stored} />
      ) : (
        <>
          <p>That pet isn't here.</p>
          <a href="#/">Back to the coop</a>
        </>
      )}
      <NavBar current="pet" />
    </main>
  );
}
