import type { ComponentChildren } from 'preact';
import { KitchenLink } from './KitchenLink';
import { sfx } from '../../audio/sfx';
import { createRng } from '../../core/rng';
import { MOVES } from '../../core/sharecode';
import type { Move, Plan } from '../../core/sharecode';
import { pickPlan } from '../../core/spar';
import type { SparResult } from '../../core/spar';
import type { CoopState, OpResult, Pet } from '../../core/types';
import { drawSparIcon } from '../../render/sparArt';
import { navigate } from '../router';
import { sparLink, useCopyLink } from '../sharing';
import { MOVE_NAMES, friendCodeText, refusalText } from '../sparText';
import { gameEnv, runOp } from '../state';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';
import { QrCode } from './QrCode';
import type { SparOutcome } from './SparResultCard';
import { UpdateButton } from './UpdateButton';

// Spar pieces shared by the Spar screen, spar links and the Adopt screens.

export const CANT_SPAR = "Couldn't spar right now. Try again.";
const USED_CODE = "You've already sparred with this code. Swap new codes for a rematch.";

export interface Fight { result: SparResult; mySide: 'a' | 'b'; outcome: SparOutcome }
export type Message = { text: string; newer?: boolean };

/** Run a spar through runOp; on success, the fight to play. */
export async function runSpar(
  build: (c: CoopState, env: ReturnType<typeof gameEnv>) => OpResult<Omit<Fight, 'outcome'> & SparOutcome>,
): Promise<{ ok: true; fight: Fight } | { ok: false; error: string }> {
  const r = await runOp(build);
  if (!r.ok) return r;
  const { result, mySide, won, repeat, rewardFood, ribbon, league } = r;
  return { ok: true, fight: { result, mySide, outcome: { won, repeat, ribbon, ...(rewardFood === undefined ? {} : { rewardFood }), ...(league ? { league } : {}) } } };
}

/** An error from a spar op, in words. */
export function sparErrorText(name: string, error: string): Message {
  if (error === 'own-code' || error === 'wrong-reply') return friendCodeText(error);
  if (error === 'used-code') return { text: USED_CODE };
  if (['asleep', 'tired', 'in-meadow', 'away', 'ran-away', 'no-pet'].includes(error)) return { text: refusalText(name, error) };
  return { text: CANT_SPAR };
}

export function MessageLine({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <div class="stack">
      <p role="alert">{message.text}</p>
      <KitchenLink text={message.text} />
      {message.newer && <UpdateButton />}
    </div>
  );
}

export function MoveIcon({ move, label }: { move: Move; label: string }) {
  return <PixelCanvas soft width={8} height={8} label={label} class="move-icon" draw={(ctx) => drawSparIcon(ctx, move, 0, 0, 1)} />;
}

/** Three round slots, each cycling Pounce → Guard → Trick, plus "Let <name> decide". Locked plans only show. */
export function PlanPicker({ pet, plan, onChange }: { pet: Pet; plan: Plan; onChange?: (plan: Plan) => void }) {
  const cycle = (i: number): void => {
    if (!onChange) return;
    sfx.play('tap');
    const next = [...plan] as Plan;
    next[i] = MOVES[(MOVES.indexOf(plan[i]!) + 1) % MOVES.length]!;
    onChange(next);
  };
  const decide = (): void => {
    sfx.play('tap');
    onChange?.(pickPlan(pet, createRng(gameEnv().randomU32())));
  };
  return (
    <section class="panel notch stack" aria-label="Your plan">
      <h3>{onChange ? 'Plan' : 'Plan locked'}</h3>
      <div class="plan-slots">
        {plan.map((m, i) =>
          onChange ? (
            <button key={i} type="button" class="plan-slot notch" aria-label={`Round ${i + 1}: ${MOVE_NAMES[m]}`} onClick={() => cycle(i)}>
              <span class="plan-round">Round {i + 1}</span>
              <MoveIcon move={m} label="" />
              <span class="plan-move">{MOVE_NAMES[m]}</span>
            </button>
          ) : (
            <div key={i} class="plan-slot locked notch" aria-label={`Round ${i + 1}: ${MOVE_NAMES[m]}`}>
              <span class="plan-round">Round {i + 1}</span>
              <MoveIcon move={m} label="" />
              <span class="plan-move">{MOVE_NAMES[m]}</span>
            </div>
          ),
        )}
      </div>
      {onChange && (
        <PixelButton variant="plain" onClick={decide}>
          Let {pet.name} decide
        </PixelButton>
      )}
    </section>
  );
}

/** Your spar code as a QR, with the link and Copy link. */
export function SparCodePanel({ code, children }: { code: string; children?: ComponentChildren }) {
  const link = sparLink(code);
  const { ref, status, copy } = useCopyLink<HTMLParagraphElement>(link);
  return (
    <section class="panel notch stack">
      {children}
      <QrCode text={link} label="Your spar QR code" />
      <p class="share-link notch" data-testid="spar-link" ref={ref}>
        {link}
      </p>
      <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

/** A code that belongs on another screen: say so and offer to open it there. */
export function WrongScreenNotice({ text, button, hash }: { text: string; button: string; hash: string }) {
  return (
    <div class="stack">
      <p role="alert">{text}</p>
      <PixelButton onClick={() => navigate(hash)}>{button}</PixelButton>
    </div>
  );
}

/** A spar code opened from Adopt: it can't be adopted, so point to Spar. */
export function SparCodeNotice({ code }: { code: string }) {
  return <WrongScreenNotice text="That's a spar code. Open it from Spar." button="Open in Spar" hash={`#/spar/${code}`} />;
}
