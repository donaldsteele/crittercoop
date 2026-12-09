import type { ComponentChildren } from 'preact';
import type { CoopState, DiaryEntry, Pet } from '../../core/types';
import { diaryDate, diaryLine } from '../diaryText';

export interface DiaryRow { entry: DiaryEntry; index: number }

/** Dated diary lines in the pet's voice. `action` adds a control to the end of each row. */
export function DiaryList({ rows, pet, c, action }: { rows: DiaryRow[]; pet: Pet; c: CoopState; action?: (r: DiaryRow) => ComponentChildren }) {
  return (
    <ul class="diary-list">
      {rows.map((r) => (
        <li key={r.index}>
          <span class="diary-date">{diaryDate(r.entry.at)}</span>
          <span class="diary-line">{diaryLine(r.entry, pet, c)}</span>
          {action?.(r)}
        </li>
      ))}
    </ul>
  );
}
