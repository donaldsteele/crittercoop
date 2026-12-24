import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { giftable, makeGift } from '../../core/giftOps';
import type { GiftItem } from '../../core/giftOps';
import { GIFT_COUNT_MAX, decodeGiftOrTeam } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrCode } from '../components/QrCode';
import { giftWhat } from '../giftText';
import { giftLink, useCopyLink } from '../sharing';
import { runOp, storage } from '../state';

/** A function, not an inline comparison, so TypeScript doesn't narrow `storage` across an await. */
const saveOk = (): boolean => storage.value === 'ok';

const keyOf = (g: { item: string; itemId: number }): string => `${g.item}:${g.itemId}`;

/** A code just made, or shown again: its QR code, link, Copy and Share. */
function GiftCode({ code, what, onClose }: { code: string; what: string; onClose: () => void }) {
  const link = giftLink(code);
  const { ref, status, copy } = useCopyLink<HTMLParagraphElement>(link);
  const share = (): void => {
    navigator.share({ title: 'Critter Coop', text: `A gift for you in Critter Coop: ${what}!`, url: link }).catch(() => {});
  };
  return (
    <section class="panel notch stack" aria-label="Gift code">
      <QrCode text={link} label={`QR code for a gift of ${what}`} />
      <p class="share-link notch" data-testid="gift-link" ref={ref}>
        {link}
      </p>
      <div class="share-actions">
        <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
        {typeof navigator.share === 'function' && <PixelButton onClick={share}>Share…</PixelButton>}
      </div>
      {status && <p role="status">{status}</p>}
      <p>The code works once on each phone.</p>
      <PixelButton variant="plain" onClick={onClose}>
        Done
      </PixelButton>
    </section>
  );
}

/** `#/gift`: pick something from the coop and make a code that gives it away. */
export function GiftScreen({ c, thanksFor }: { c: CoopState; thanksFor?: string }) {
  const friend = thanksFor ? c.reports?.find((r) => r.id === thanksFor)?.friend : undefined;
  const rows = giftable(c);
  const [picked, setPicked] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [shown, setShown] = useState<{ code: string; what: string } | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const row = rows.find((r) => keyOf(r) === picked) ?? null;
  const maxOf = (spare: number): number => Math.min(GIFT_COUNT_MAX, spare);
  const countOf = (r: { item: string; itemId: number; spare: number }): number =>
    Math.min(Math.max(counts[keyOf(r)] ?? 1, 1), maxOf(r.spare));
  const step = (r: { item: string; itemId: number; spare: number }, by: number): void => {
    sfx.play('tap');
    setCounts({ ...counts, [keyOf(r)]: Math.min(Math.max(countOf(r) + by, 1), maxOf(r.spare)) });
  };

  const make = async (): Promise<void> => {
    if (!row || inFlight.current) return;
    if (!saveOk()) {
      sfx.play('error');
      setError(true);
      return;
    }
    const g: GiftItem = { item: row.item, itemId: row.itemId, count: countOf(row) };
    sfx.play('tap');
    inFlight.current = true;
    setBusy(true);
    const r = await runOp((s, env) => makeGift(s, g, env));
    inFlight.current = false;
    setBusy(false);
    if (!r.ok || !saveOk()) {
      sfx.play('error');
      setError(true);
      return;
    }
    setError(false);
    setPicked(null);
    setShown({ code: r.code, what: giftWhat(g) });
  };

  const made = [...(c.giftsMade ?? [])].reverse().flatMap((m) => {
    const d = decodeGiftOrTeam(m.code);
    return d.ok && d.kind === 'gift' ? [{ code: m.code, what: giftWhat(d.payload) }] : [];
  });

  return (
    <main class="screen">
      <header class="screen-head">
        <h2>{friend ? `A thank-you for ${friend.name}` : 'Send a gift'}</h2>
      </header>
      {shown && <GiftCode code={shown.code} what={shown.what} onClose={() => setShown(null)} />}
      {rows.length === 0 ? (
        <p>Nothing to give yet. Bring special snacks and keepsakes home from trips, or cook treats in the Kitchen.</p>
      ) : (
        <section class="stack" aria-label="What to give">
          <ul class="gift-rows">
            {rows.map((r) => {
              const id = `gift-${keyOf(r).replace(':', '-')}`;
              return (
                <li key={keyOf(r)} class="gift-row notch">
                  <label for={id}>
                    <input id={id} type="radio" name="gift" checked={picked === keyOf(r)} onChange={() => setPicked(keyOf(r))} />{' '}
                    {r.name}
                  </label>
                  <span class="gift-have">You have {r.spare}</span>
                  {picked === keyOf(r) && (
                  <span class="gift-step">
                    <button type="button" class="pixel-btn notch plain head-btn" aria-label={`Fewer ${r.name}`} disabled={countOf(r) <= 1} onClick={() => step(r, -1)}>
                      −
                    </button>
                    <output aria-label={`${r.name} to give`}>{countOf(r)}</output>
                    <button type="button" class="pixel-btn notch plain head-btn" aria-label={`More ${r.name}`} disabled={countOf(r) >= maxOf(r.spare)} onClick={() => step(r, 1)}>
                      +
                    </button>
                  </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p>It leaves your coop as soon as you make the code.</p>
          <PixelButton disabled={!row || busy} onClick={() => void make()}>
            Make gift code
          </PixelButton>
          {error && <p role="alert">Couldn't make a gift code. Try again.</p>}
        </section>
      )}
      {made.length > 0 && (
        <section class="panel notch stack" aria-label="Gifts you made">
          <h3>Gifts you made</h3>
          <ul class="opponents">
            {made.map((m) => (
              <li key={m.code}>
                <span>{m.what}</span>{' '}
                <PixelButton variant="plain" onClick={() => setShown({ code: m.code, what: m.what })}>
                  Show code
                </PixelButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      <a href="#/">Back to the coop</a>
      <NavBar current={thanksFor ? 'giftThanks' : 'gift'} />
    </main>
  );
}
