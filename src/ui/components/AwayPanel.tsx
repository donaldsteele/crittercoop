import { revealedSteps, timeLeft } from '../../core/expedition';
import { openEncounter } from '../../core/expeditionPlan';
import type { Expedition } from '../../core/types';
import { placeName } from '../questText';
import { countdown } from '../screens/Onboarding';
import { useClock } from '../screens/CoopScreen';

/**
 * A pet out on a trip: where it went, when it's back, a link to its waiting choice, and the trip so far, newest
 * last. Ticks every second and runs a game tick when the trip ends, which brings the pet home.
 */
export function AwayPanel({ petId, name, trip }: { petId: string; name: string; trip: Expedition }) {
  const t = useClock(trip.endsAt);
  const place = placeName(trip.placeId);
  const steps = revealedSteps(trip, t);
  const waiting = openEncounter(trip, t) !== undefined;
  return (
    <section class="away-panel notch stack">
      <p>
        <strong>{trip.kind === 'search' ? `You're searching ${place} for ${name}.` : trip.friend ? `${name} is exploring ${place} with ${trip.friend.name}.` : `${name} is exploring ${place}.`}</strong>
      </p>
      {/* Always rendered, so the link is announced once when an encounter opens. */}
      <p role="status" aria-live="polite">
        {waiting && <a href={`#/quest/${petId}`}>{name} needs you!</a>}
      </p>
      {/* The countdown stays outside the live region, or screen readers would read it every second. */}
      <p class="sub" data-testid="away-countdown">Back in {countdown(timeLeft(trip, t))}</p>
      {/* Always rendered, so steps revealed later are announced. */}
      <ul class="trip-log" aria-live="polite" aria-label="The trip so far">
        {steps.map((s, i) => (
          <li key={i}>{s.text}</li>
        ))}
      </ul>
    </section>
  );
}
