// The world's news strip: what the Coop screen's banners and cards announced, one line at a time (v0.19.0).
import { petStatus, unseenReports } from '../core/expeditionOps';
import { openEncounter } from '../core/expeditionPlan';
import type { CoopState, PetEntry } from '../core/types';
import { TUNING } from '../data';
import { countdown } from './screens/Onboarding';

export type NewsOpen = { kind: 'link'; href: string } | { kind: 'report'; id: string } | { kind: 'nest' };

export interface NewsItem { key: string; text: string; more?: string; open: NewsOpen }

const inCoop = (c: CoopState): PetEntry[] => Object.values(c.pets).filter((e) => e.life.place === 'coop');

/** Coop pets with a trip choice waiting at `t`, in coop order. */
export function needyPets(c: CoopState, t: number): PetEntry[] {
  return inCoop(c).filter((e) => e.life.away && openEncounter(e.life.away, t) !== undefined);
}

/** The Coop screen's backup nudge: a coop with pets, not backed up for two weeks. */
export function needsBackup(c: CoopState, t: number): boolean {
  return Object.keys(c.pets).length > 0 && t - (c.settings.lastBackupAt ?? c.createdAt) > TUNING.backupNudgeMs;
}

/** The news at `t`, most urgent first: a waiting choice, a trip report, notes, the next hatch, the backup nudge. */
export function newsItems(c: CoopState, t: number): NewsItem[] {
  const items: NewsItem[] = [];
  const needy = needyPets(c, t);
  if (needy[0]) {
    const first = needy[0].pet;
    items.push({
      key: 'needy',
      text: `${first.name} needs you!`,
      ...(needy.length > 1 ? { more: `+${needy.length - 1} more` } : {}),
      open: { kind: 'link', href: `#/quest/${first.id}` },
    });
  }
  const report = unseenReports(c)[0];
  if (report) items.push({ key: `report:${report.id}`, text: `${report.petName} is back! See the report`, open: { kind: 'report', id: report.id } });
  for (const e of inCoop(c)) {
    if (petStatus(e) !== 'ran-away') continue;
    items.push({ key: `note:${e.pet.id}`, text: `${e.pet.name} left a note`, open: { kind: 'link', href: `#/note/${e.pet.id}` } });
  }
  const hatchAt = Math.min(...c.eggs.filter((e) => e.incubating).map((e) => e.hatchAt ?? t));
  if (hatchAt !== Infinity) items.push({ key: 'egg', text: `Egg hatches in ${countdown(hatchAt - t)}`, open: { kind: 'nest' } });
  if (needsBackup(c, t)) items.push({ key: 'backup', text: 'Time to back up your coop!', open: { kind: 'link', href: '#/settings' } });
  return items;
}
