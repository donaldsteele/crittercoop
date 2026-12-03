import type { Needs } from '../../core/types';

const BARS: readonly { key: keyof Needs; label: string; color: string }[] = [
  { key: 'hunger', label: 'Hunger', color: 'orange' },
  { key: 'fun', label: 'Fun', color: 'rose' },
  { key: 'energy', label: 'Energy', color: 'teal' },
];

/** A row of `count` pixel segments filled in proportion to `value` (0..100). */
export function Segments({ label, value, count, color }: { label: string; value: number; count: number; color: string }) {
  const on = Math.round((Math.min(100, Math.max(0, value)) / 100) * count);
  return (
    <div
      class={`segs ${color}`}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      {Array.from({ length: count }, (_, i) => (
        <i key={i} class={i < on ? 'on' : undefined} />
      ))}
    </div>
  );
}

/** Hunger, Fun and Energy as 8-segment bars. */
export function NeedsBars({ needs }: { needs: Needs }) {
  return (
    <div class="needs">
      {BARS.map((b) => (
        <div key={b.key} class="bar-row">
          <span>{b.label}</span>
          <Segments label={b.label} value={needs[b.key]} count={8} color={b.color} />
        </div>
      ))}
    </div>
  );
}
