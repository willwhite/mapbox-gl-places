import { describe, expect, it } from 'vitest';
import { fmtTime, hoursStatus, nowIn, parseHours } from '../src/logic/hours.ts';

const MON = 0, TUE = 1, FRI = 4, SAT = 5, SUN = 6;
const at = (day: number, hh: number, mm = 0) => ({ day, minutes: hh * 60 + mm });
const t = (hh: number, mm = 0) => fmtTime(hh * 60 + mm);

describe('parseHours', () => {
  it('returns null for empty input', () => {
    expect(parseHours('')).toBeNull();
    expect(parseHours(undefined)).toBeNull();
  });

  it('parses day ranges and single days', () => {
    const w = parseHours('Mo-Fr 09:00-17:00; Sa 10:00-14:00')!;
    expect(w[MON]).toEqual([[540, 1020]]);
    expect(w[FRI]).toEqual([[540, 1020]]);
    expect(w[SAT]).toEqual([[600, 840]]);
    expect(w[SUN]).toEqual([]);
  });

  it('parses the documented Places API example', () => {
    const w = parseHours('Mo 12:00-21:00; Tu 12:00-21:00; We 12:00-14:00; Th 12:00-21:00; Fr 12:00-21:00')!;
    expect(w[2]).toEqual([[720, 840]]);
    expect(w[SAT]).toEqual([]);
  });

  it('parses day lists, split shifts and wrap-around ranges', () => {
    const w = parseHours('Mo,We 08:00-12:00,13:00-17:00; Sa-Mo 10:00-12:00')!;
    expect(w[2]).toEqual([[480, 720], [780, 1020]]);
    expect(w[SAT]).toEqual([[600, 720]]);
    expect(w[SUN]).toEqual([[600, 720]]);
    expect(w[MON]).toEqual([[600, 720]]); // later rule wins
  });

  it('parses a closing time of 24:00, as seen in live responses', () => {
    const w = parseHours('Mo 12:00-24:00; Tu 12:00-24:00')!;
    expect(w[MON]).toEqual([[720, 1440]]);
    expect(hoursStatus(w, at(MON, 23, 30))).toEqual({ open: true, text: `Open until ${t(0)}` });
    expect(hoursStatus(w, at(MON, 11)).text).toBe(`Closed, opens at ${t(12)}`);
  });

  it('handles off/closed, 24/7 and skips holiday rules', () => {
    expect(parseHours('Mo-Su 09:00-17:00; Su off')![SUN]).toEqual([]);
    expect(parseHours('Mo-Fr 09:00-17:00; Sa closed')![SAT]).toEqual([]);
    expect(parseHours('24/7')!.every((d) => d.length === 1 && d[0][0] === 0 && d[0][1] === 1440)).toBe(true);
    expect(parseHours('Mo-Fr 09:00-17:00; PH off')![MON]).toEqual([[540, 1020]]);
  });

  it('returns null for formats it does not understand, so the card shows the raw string', () => {
    expect(parseHours('Mo-Fr 9am-5pm')).toBeNull();
    expect(parseHours('sunrise-sunset')).toBeNull();
    expect(parseHours('Jan-Mar Mo 09:00-17:00')).toBeNull();
  });
});

describe('hoursStatus', () => {
  const week = parseHours('Mo-Fr 09:00-17:00; Sa 10:00-14:00')!;

  it('is open inside a span', () => {
    expect(hoursStatus(week, at(MON, 12))).toEqual({ open: true, text: `Open until ${t(17)}` });
  });

  it('is closed before opening the same day', () => {
    expect(hoursStatus(week, at(MON, 8))).toEqual({ open: false, text: `Closed, opens at ${t(9)}` });
  });

  it('treats the closing minute as closed', () => {
    expect(hoursStatus(week, at(MON, 17)).open).toBe(false);
  });

  it('points to tomorrow or a later day', () => {
    expect(hoursStatus(week, at(FRI, 18)).text).toBe(`Closed, opens tomorrow at ${t(10)}`);
    expect(hoursStatus(week, at(SAT, 15)).text).toBe(`Closed, opens Mon at ${t(9)}`);
  });

  it('handles spans past midnight from the previous day', () => {
    const late = parseHours('Fr-Sa 18:00-02:00')!;
    expect(hoursStatus(late, at(SAT, 1))).toEqual({ open: true, text: `Open until ${t(2)}` });
    expect(hoursStatus(late, at(FRI, 23)).open).toBe(true);
    expect(hoursStatus(late, at(SUN, 3)).open).toBe(false);
  });

  it('says open 24 hours for 24/7', () => {
    expect(hoursStatus(parseHours('24/7')!, at(TUE, 3)).text).toBe('Open 24 hours');
  });

  it('says closed when there are no hours at all', () => {
    expect(hoursStatus(Array.from({ length: 7 }, () => []), at(MON, 12))).toEqual({ open: false, text: 'Closed' });
  });
});

describe('nowIn', () => {
  it('reads day and minutes in the given time zone', () => {
    // 2026-12-28 is a Monday. 23:30 UTC is 00:30 Tuesday in Brussels (UTC+1 in winter).
    const d = new Date(Date.UTC(2026, 11, 28, 23, 30));
    expect(nowIn('UTC', d)).toEqual({ day: MON, minutes: 23 * 60 + 30 });
    expect(nowIn('Europe/Brussels', d)).toEqual({ day: TUE, minutes: 30 });
  });

  it('falls back to device time for an invalid zone', () => {
    const d = new Date(Date.UTC(2026, 11, 28, 12, 0));
    expect(nowIn('Not/AZone', d)).toEqual({ day: (d.getDay() + 6) % 7, minutes: d.getHours() * 60 + d.getMinutes() });
  });
});
