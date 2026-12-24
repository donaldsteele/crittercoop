import { expect, test } from 'vitest';
import { festivalWeek, localDay, localMonth, tzOffset, weekday } from './day';

const MIN = 60_000;
/** The instant that is `y-m-d h:mi` local time at a `getTimezoneOffset`-style offset (minutes, UTC minus local). */
const local = (m: number, d: number, h: number, mi: number, offsetMin: number): number => Date.UTC(2026, m, d, h, mi) + offsetMin * MIN;

test('festivalWeek: Mon 2026-12-21 00:00 and Sun 2026-12-27 23:59 local are week 2973 at offsets -840, 0 and 600; Mon 2026-12-28 00:00 is 2974', () => {
  for (const off of [-840, 0, 600]) {
    expect(festivalWeek(local(11, 21, 0, 0, off), off), `${off}`).toBe(2973);
    expect(festivalWeek(local(11, 27, 23, 59, off), off), `${off}`).toBe(2973);
    expect(festivalWeek(local(11, 28, 0, 0, off), off), `${off}`).toBe(2974);
    expect(festivalWeek(local(11, 20, 23, 59, off), off), `${off}`).toBe(2972);
  }
  // Two offsets on the same local date agree.
  expect(festivalWeek(local(11, 23, 9, 0, -840), -840)).toBe(festivalWeek(local(11, 23, 9, 0, 600), 600));
  expect(localDay(local(11, 21, 0, 0, 600), 600)).toBe(localDay(local(11, 21, 0, 0, -840), -840));
});

test('weekday is 0 on Monday and 6 on Sunday; festivalWeek uses the offset of the instant (a summer-time change mid-week keeps one week)', () => {
  for (const off of [-840, 0, 600]) {
    expect(weekday(local(11, 21, 0, 0, off), off)).toBe(0);
    expect(weekday(local(11, 23, 12, 0, off), off)).toBe(2);
    expect(weekday(local(11, 27, 23, 59, off), off)).toBe(6);
    expect(weekday(local(11, 28, 0, 0, off), off)).toBe(0);
  }
  // A week that starts on winter time (UTC+1, offset -60) and ends on summer time (UTC+2, offset -120).
  const monWinter = local(2, 23, 0, 0, -60);
  const sunSummer = local(2, 29, 23, 59, -120);
  expect(festivalWeek(sunSummer, -120)).toBe(festivalWeek(monWinter, -60));
  expect(festivalWeek(local(2, 30, 0, 0, -120), -120)).toBe(festivalWeek(monWinter, -60) + 1);
  // Monday 00:30 summer time read with the stale winter offset would still be Sunday: the instant's own offset matters.
  const monSummer = local(2, 30, 0, 30, -120);
  expect(festivalWeek(monSummer, -120)).toBe(festivalWeek(monWinter, -60) + 1);
  expect(festivalWeek(monSummer, -60)).toBe(festivalWeek(monWinter, -60));
  // The default offset is the machine's own for that instant.
  const now = Date.UTC(2026, 11, 23, 12);
  expect(tzOffset(now)).toBe(new Date(now).getTimezoneOffset());
  expect(festivalWeek(now)).toBe(festivalWeek(now, tzOffset(now)));
  expect(weekday(now)).toBe(weekday(now, tzOffset(now)));
  expect(localDay(now)).toBe(localDay(now, tzOffset(now)));
});

test('localMonth: 2026-02-28 23:59 and 2026-03-01 00:00 local are months 1 and 2 at offsets -840, 0 and 600', () => {
  const at = (m: number, d: number, h: number, mi: number, off: number): number => Date.UTC(2026, m, d, h, mi) + off * MIN;
  for (const off of [-840, 0, 600]) {
    expect(localMonth(at(1, 28, 23, 59, off), off), `${off}`).toBe(1);
    expect(localMonth(at(2, 1, 0, 0, off), off), `${off}`).toBe(2);
  }
  expect(localMonth(Date.UTC(2026, 11, 15, 12))).toBe(11);
});
