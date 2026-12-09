import type { CoopState } from '../../core/types';
import { DiaryList } from '../components/DiaryList';
import type { DiaryRow } from '../components/DiaryList';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { diaryDate, diaryMonth, visibleDiary } from '../diaryText';
import { navigate } from '../router';

/** `#/pet/<id>/diary`: every diary line, newest first, under month headings. */
export function DiaryScreen({ c, id }: { c: CoopState; id: string }) {
  const stored = c.pets[id];
  if (!stored) {
    return (
      <main class="screen">
        <p>That pet isn't here.</p>
        <a href="#/">Back to the coop</a>
        <NavBar current="diary" />
      </main>
    );
  }
  const { pet, life } = stored;
  const months: { title: string; rows: DiaryRow[] }[] = [];
  for (const r of visibleDiary(life)) {
    const title = diaryMonth(r.entry.at);
    const last = months[months.length - 1];
    if (last?.title === title) last.rows.push(r);
    else months.push({ title, rows: [r] });
  }
  return (
    <main class="screen">
      <header class="screen-head">
        <h2>{pet.name}'s diary</h2>
      </header>
      {months.length === 0 && <p class="hint">Nothing in {pet.name}'s diary yet.</p>}
      {months.map((m) => (
        <section key={m.title} class="panel notch stack">
          <h3>{m.title}</h3>
          <DiaryList
            rows={m.rows}
            pet={pet}
            c={c}
            action={(r) => (
              <PixelButton variant="plain" class="diary-card-btn" aria-label={`Postcard for ${diaryDate(r.entry.at)}`} onClick={() => navigate(`#/pet/${id}/postcard/${r.index}`)}>
                Postcard
              </PixelButton>
            )}
          />
        </section>
      ))}
      <a href={`#/pet/${id}`}>Back to {pet.name}</a>
      <NavBar current="diary" />
    </main>
  );
}
