import { sfx } from '../../audio/sfx';
import { achievementRows, chooseTitle, titleOf } from '../../core/achievements';
import type { AchievementGroup } from '../../data';
import { getDecor } from '../../data/decor';
import { getHat } from '../../data/hats';
import { drawDecor } from '../../render/decorArt';
import { drawHatIcon } from '../../render/hats';
import type { CoopState } from '../../core/types';
import { runOp } from '../state';
import { GROUP_NAMES, earnedText, titleCountText, titleProgressText, unlocksText, yourTitleText } from '../titleText';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';

const GROUPS = Object.keys(GROUP_NAMES) as AchievementGroup[];

/** The titles wall: every title with how to earn it, progress or the day it was earned, and the hat or decoration it pays. */
export function TitlesTab({ c }: { c: CoopState }) {
  const rows = achievementRows(c);
  const choose = (id: number | null): void => {
    sfx.play('tap');
    void runOp((s) => chooseTitle(s, id));
  };
  return (
    <>
      <p class="sub">{titleCountText(rows.filter((r) => r.earnedAt !== undefined).length, rows.length)}</p>
      <div class="title-pick">
        <p class="title-current">{yourTitleText(titleOf(c)?.title)}</p>
        <PixelButton variant="plain" onClick={() => choose(null)}>
          No title
        </PixelButton>
      </div>
      {GROUPS.map((g) => (
        <section key={g} class="journal-place notch">
          <h3>{GROUP_NAMES[g]}</h3>
          <ul class="title-rows">
            {rows.filter((r) => r.def.group === g).map(({ def, n, earnedAt }) => {
              const hat = def.hat === undefined ? undefined : getHat(def.hat);
              const decor = def.decor === undefined ? undefined : getDecor(def.decor);
              return (
                <li key={def.id} class={earnedAt === undefined ? 'title-row unfound' : 'title-row'}>
                  <strong>{def.title}</strong>
                  <span class="hint">{def.how}</span>
                  <span class="hint">{earnedAt === undefined ? titleProgressText(n, def.need) : earnedText(earnedAt)}</span>
                  {hat && (
                    <span class="title-hat hint">
                      <PixelCanvas width={12} height={12} label="" class="hat-icon" draw={(ctx) => drawHatIcon(ctx, hat.id, 0, 0, 1)} />
                      {unlocksText(hat.name)}
                    </span>
                  )}
                  {decor && (
                    <span class="title-hat hint">
                      <PixelCanvas width={12} height={12} label="" class="decor-icon" draw={(ctx) => drawDecor(ctx, decor.id, 0, 0, 1)} />
                      {unlocksText(decor.name)}
                    </span>
                  )}
                  {earnedAt !== undefined && (
                    <PixelButton variant="plain" aria-pressed={c.title === def.id} onClick={() => choose(def.id)}>
                      Use this title
                    </PixelButton>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
