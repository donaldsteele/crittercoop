import { useEffect, useMemo, useState } from 'preact/hooks';
import { recordGameNight } from '../../core/gameNightOps';
import { encodeTrophyCode } from '../../core/sharecode';
import { champion, tournamentTrophy } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import type { CoopState } from '../../core/types';
import { CANT_RECORD, CHAMPION_OF_GAME_NIGHT, SCAN_IN_APP, SCAN_WITH_YOUR_PHONE } from '../gameNightText';
import { trophyLink, useCopyLink } from '../sharing';
import { now, runOp } from '../state';
import { Bracket, entrantPets } from './Bracket';
import { PetStill } from './PetStill';
import { PixelButton } from './PixelButton';
import { QrCode } from './QrCode';

/** True while one of the host's own entrants still lacks this night's result. */
function ownLeftToRecord(c: CoopState, t: Tournament): boolean {
  return t.entrants.some((e) => {
    const entry = e.coopId === c.coopId ? c.pets[e.petId] : undefined;
    return entry !== undefined && !entry.life.gameNight?.nights.includes(t.nightId);
  });
}

/**
 * The end of the night: the champion, the bracket and the trophy code for everyone to scan. The host's own pets get
 * their results when this first shows; showing it again (a reload, a return) finds them recorded and does nothing.
 */
export function ChampionPanel({ c, t, onEnd }: { c: CoopState; t: Tournament; onEnd: () => void }) {
  const champ = champion(t)!;
  const winner = t.entrants[champ]!;
  const pet = useMemo(() => entrantPets(t)[champ] ?? null, [t.nightId, champ]);
  // Made once per showing: the night id, not the date, is what makes a trophy count once.
  const trophy = useMemo(() => tournamentTrophy(t, now()), [t.nightId]);
  const link = useMemo(() => trophyLink(encodeTrophyCode(trophy)), [trophy]);
  const { ref, status, copy } = useCopyLink<HTMLParagraphElement>(link);
  const [recorded, setRecorded] = useState<'saved' | 'failed' | null>(null);

  useEffect(() => {
    if (!ownLeftToRecord(c, t)) return;
    void runOp((s) => recordGameNight(s, trophy)).then((r) => {
      if (r.ok) setRecorded(r.recorded.length > 0 ? 'saved' : null);
      else if (r.error !== 'none-played') setRecorded('failed');
    });
  }, [t.nightId]);

  return (
    <>
      <section class="panel notch stack champion">
        {pet && <PetStill pet={pet} size="large" label={winner.name} />}
        <h3>{CHAMPION_OF_GAME_NIGHT}</h3>
        <p>
          <strong>{winner.name}</strong> · {winner.coopName}
        </p>
        {recorded === 'saved' && <p role="status">Your pets' results are on their pages.</p>}
        {recorded === 'failed' && <p role="alert">{CANT_RECORD}</p>}
      </section>
      <Bracket t={t} />
      <section class="panel notch stack">
        <p>
          <strong>{SCAN_WITH_YOUR_PHONE}</strong>
        </p>
        <p class="hint">{SCAN_IN_APP}</p>
        <QrCode text={link} label="Trophy QR code" />
        <p class="share-link notch" data-testid="trophy-link" ref={ref}>
          {link}
        </p>
        <PixelButton variant="plain" onClick={() => void copy()}>
          Copy link
        </PixelButton>
        {status && <p role="status">{status}</p>}
      </section>
      <PixelButton onClick={onEnd}>End night</PixelButton>
    </>
  );
}
