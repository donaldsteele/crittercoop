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
    <section class="away-panel notch stack" aria-live="polite">
      <p>
        <strong>{trip.kind === 'search' ? `Looking for ${name} in ${place}.` : `${name} is exploring ${place}.`}</strong>
      </p>
      <p class="sub">Back in {countdown(timeLeft(trip, t))}</p>
      {steps.length > 0 && (
        <ul class="trip-log">
          {steps.map((s, i) => (
            <li key={i}>{s.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
