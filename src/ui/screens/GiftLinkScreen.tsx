import { useMemo, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { takeGift } from '../../core/giftOps';
import { decodeGiftOrTeam } from '../../core/sharecode';
import type { GiftPayload } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { WrongScreenNotice } from '../components/sparParts';
import { UpdateButton } from '../components/UpdateButton';
import { DECORATE_HEAD } from '../decorText';
import { BROKEN_GIFT, NEWER_GIFT, NOT_GIFT, giftOrTeamNotice, giftWhat, takeGiftError } from '../giftText';
import { onboarding, runOp } from '../state';

/** Where a taken gift can be found. */
const whereTo = (p: GiftPayload): { href: string; label: string } =>
  p.item === 'trinket' ? { href: '#/journal/trinkets', label: 'See it in the Journal' }
    : p.item === 'decor' ? { href: '#/decorate', label: DECORATE_HEAD }
    : { href: '#/kitchen', label: 'Open the Kitchen' };

function TakeGift({ payload }: { payload: GiftPayload }) {
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const take = async (): Promise<void> => {
    if (busy || taken) return;
    setBusy(true);
    const r = await runOp((s, env) => takeGift(s, payload, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(takeGiftError(r.error));
      return;
    }
    sfx.play('love');
    setError(null);
    setTaken(true);
  };
  const where = whereTo(payload);
  return (
    <div class="stack">
      <p>
        {payload.senderCoopName} sent you {giftWhat(payload)}
      </p>
      {taken ? (
        <>
          <p role="status">Added to your coop!</p>
          <a href={where.href} class="pixel-btn notch plain">
            {where.label}
          </a>
        </>
      ) : (
        <PixelButton disabled={busy} onClick={() => void take()}>
          Take it
        </PixelButton>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** `#/gift/<code>`: a friend's gift, opened from a tapped link or the camera. */
export function GiftLinkScreen({ code, c }: { code: string; c: CoopState | null }) {
  const decoded = useMemo(() => decodeGiftOrTeam(code), [code]);
  const ready = c !== null && !onboarding.value;
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Gift</h2>
      </header>
      {!ready ? (
        <p>Start your coop first, then open this link again.</p>
      ) : decoded.ok ? (
        decoded.kind === 'gift' ? (
          <TakeGift key={code} payload={decoded.payload} />
        ) : (
          <WrongScreenNotice {...giftOrTeamNotice('team', code)} />
        )
      ) : decoded.error === 'corrupt' ? (
        <p role="alert">{BROKEN_GIFT}</p>
      ) : decoded.error === 'newer-version' || decoded.error === 'unknown-content' ? (
        <div class="stack">
          <p role="alert">{NEWER_GIFT}</p>
          <UpdateButton />
        </div>
      ) : (
        <p role="alert">{NOT_GIFT}</p>
      )}
      {ready && <NavBar current="giftCode" />}
    </main>
  );
}
