// Care for one pet, shared by the pet page and the pet panel in the world.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import type { Reaction } from '../core/care';
import { tuckIn } from '../core/bondOps';
import { carePet, feedPet } from '../core/coop';
import { hash32 } from '../core/hash';
import { feedTreat } from '../core/kitchen';
import { advance } from '../core/needs';
import { createRng } from '../core/rng';
import { say, speechContextFor } from '../core/speech';
import type { SpeechContext } from '../core/speech';
import type { PetEntry, PetId } from '../core/types';
import { REACTION_SOUNDS } from './careSounds';
import { now, runOp } from './state';

const SPEAK_EVERY_MS = 20_000;

export type CareAction = 'pat' | 'ball' | 'rest' | number | { treat: number };

/** Speech: a greeting on open, reaction lines on care, and a mood line every 20 s after the last line. */
export function useSpeech(entry: PetEntry) {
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

/**
 * Feeds a food (a number), a treat, pats, tosses a ball for or rests/wakes the pet. A refusal plays the error sound and returns null;
 * otherwise the reaction is returned, for the caller to speak and sound (see careSound).
 */
export async function runCare(id: PetId, action: CareAction): Promise<Reaction | null> {
  const r = await runOp((s, env) =>
    typeof action === 'number'
      ? feedPet(s, id, action, env)
      : typeof action === 'object'
        ? feedTreat(s, id, action.treat, env)
        : carePet(s, id, action, env),
  );
  if (!r.ok) {
    sfx.play('error');
    return null;
  }
  return r.reaction;
}

/** The sound for a care reaction: a happy pat is a love note. */
export function careSound(action: CareAction, reaction: Reaction) {
  return action === 'pat' && reaction === 'happy' ? 'love' : REACTION_SOUNDS[reaction];
}

/** Tucks a sleeping pet in, with the sleep sound; a refusal plays the error sound and returns false. */
export async function runTuck(id: PetId): Promise<boolean> {
  const r = await runOp((s, env) => tuckIn(s, id, env));
  if (!r.ok) {
    sfx.play('error');
    return false;
  }
  sfx.play('sleep');
  return true;
}
