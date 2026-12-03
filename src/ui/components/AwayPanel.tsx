import { revealedSteps, timeLeft } from '../../core/expedition';
import type { Expedition } from '../../core/types';
import { placeName } from '../questText';
import { countdown } from '../screens/Onboarding';
import { useClock } from '../screens/CoopScreen';

/**
 * A pet out on a trip: where it went, when it's back, and the trip so far, newest last. Ticks every second and runs
 * a game tick when the trip ends, which brings the pet home.
 */
export function AwayPanel({ name, trip }: { name: string; trip: Expedition }) {
  const t = useClock(trip.endsAt);
  const place = placeName(trip.placeId);
  const steps = revealedSteps(trip, t);
  return (
    <section class="away-panel notch stack">
      <p>
        <strong>{trip.kind === 'search' ? `You're searching ${place} for ${name}.` : `${name} is exploring ${place}.`}</strong>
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
