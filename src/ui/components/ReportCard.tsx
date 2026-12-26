import { sfx } from '../../audio/sfx';
import { markReportSeen } from '../../core/expeditionOps';
import type { ExpeditionReport } from '../../core/types';
import { getPlace } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { navigate } from '../router';
import { lootText, placeName } from '../questText';
import { runOp } from '../state';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';

/** A finished trip: where the pet went, what happened, and what it brought home. `onSeen` runs after Nice! marks it seen. */
export function ReportCard({ report, onSeen }: { report: ExpeditionReport; onSeen?: () => void }) {
  const place = getPlace(report.placeId);
  const search = report.kind === 'search';
  const earlyHome = report.fearHit && Object.keys(report.loot.foods).length === 0;
  const seen = async (): Promise<void> => {
    sfx.play('tap');
    await runOp((c) => markReportSeen(c, report.id));
    onSeen?.();
  };
  return (
    <section class="panel notch report-card stack" aria-labelledby={`report-${report.id}`}>
      <div class="report-head">
        {place && (
          <PixelCanvas
            soft
            width={48}
            height={48}
            label={place.name}
            class="place-icon"
            draw={(ctx) => drawExpeditionIcon(ctx, place.key, 0, 0, 3)}
          />
        )}
        <div>
          <h2 id={`report-${report.id}`}>{search ? `You found ${report.petName}!` : `${report.petName} is back!`}</h2>
          <p class="sub">{placeName(report.placeId)}</p>
          {report.friend && <p class="sub">with {report.friend.name} from {report.friend.coopName}</p>}
        </div>
      </div>
      <ul class="trip-log">
        {report.steps.map((s, i) => (
          <li key={i}>{s.text}</li>
        ))}
      </ul>
      {!search && (earlyHome ? <p class="reward notch">Came home early.</p> : <p class="reward notch">Found: {lootText(report.loot)}</p>)}
      {!search && report.eggSkipped && <p class="reward notch">No room for the egg.</p>}
      {report.friend && (
        <PixelButton variant="plain" onClick={() => navigate(`#/gift/thanks/${report.id}`)}>
          Send {report.friend.name} a thank-you
        </PixelButton>
      )}
      <PixelButton onClick={() => void seen()}>Nice!</PixelButton>
    </section>
  );
}
