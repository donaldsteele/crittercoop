import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { giftReady, collectGift } from '../../core/bondOps';
import type { TrickKey } from '../../core/bond';
import type { PetEntry } from '../../core/types';
import { FOODS } from '../../data';
import { GIFT_FAILED_TEXT, giftFoundText, trickLine } from '../bondText';
import { now, runOp } from '../state';
import { PixelButton } from './PixelButton';

const TRICK_MS = 1200;
const GIFT_MSG_MS = 5000;
const TRICK_LINE_MS = 3000;

/** Trick state for the sprite wrapper: the class to put on it, the animationend handler, and the press handler. */
export function useTricks(name: string, known: TrickKey[]) {
  const [playing, setPlaying] = useState<TrickKey | null>(null);
  const [line, setLine] = useState('');
  const busy = useRef(false);
  const next = useRef(0);
  const [presses, setPresses] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lineTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const end = (): void => {
    clearTimeout(timer.current);
    busy.current = false;
    setPlaying(null);
  };
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(lineTimer.current); }, []);
  const play = (): void => {
    if (busy.current || known.length === 0) return;
    const trick = known[next.current % known.length]!;
    next.current = (next.current + 1) % known.length;
    busy.current = true;
    setPlaying(trick);
    setPresses((n) => n + 1); // a new key remounts the line, so a repeat of the same words is announced again
    setLine(trickLine(name, trick));
    sfx.play('love');
    timer.current = setTimeout(end, TRICK_MS);
    clearTimeout(lineTimer.current);
    lineTimer.current = setTimeout(() => setLine(''), TRICK_LINE_MS);
  };
  return { playing, line, presses, play, end };
}

/** The Trick button and its live region; the region stays mounted so the line is announced. */
export function TrickRow({ show, line, presses = 0, onPlay }: { show: boolean; line: string; presses?: number; onPlay: () => void }) {
  return (
    <>
      {show && (
        <PixelButton variant="plain" onClick={onPlay}>
          Trick
        </PixelButton>
      )}
      <p key={presses} class={line ? 'hint' : 'visually-hidden'} role="status" aria-live="polite">
        {line}
      </p>
    </>
  );
}

/** A Best pet's daily gift: the offer and an Open gift button, then a live line saying what was found. */
export function GiftRow({ entry, show }: { entry: PetEntry; show: boolean }) {
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (text: string): void => {
    clearTimeout(timer.current);
    setMsg(text);
    timer.current = setTimeout(() => setMsg(''), GIFT_MSG_MS);
  };
  const statusRef = useRef<HTMLParagraphElement>(null);
  const ready = show && giftReady(entry, now());
  const open = async (): Promise<void> => {
    const r = await runOp((c, env) => collectGift(c, entry.pet.id, env));
    if (!r.ok) {
      sfx.play('error');
      say(GIFT_FAILED_TEXT);
      return;
    }
    sfx.play('feed');
    statusRef.current?.focus();
    say(`+1 ${FOODS.find((f) => f.id === r.foodId)?.name ?? 'food'}`);
  };
  return (
    <>
      {ready && (
        <div class="gift-row">
          <p class="hint">{giftFoundText(entry.pet.name)}</p>
          <PixelButton onClick={() => void open()}>Open gift</PixelButton>
        </div>
      )}
      <p class={msg ? 'hint' : 'visually-hidden'} role="status" aria-live="polite" data-gift-status tabIndex={-1} ref={statusRef}>
        {msg}
      </p>
    </>
  );
}
