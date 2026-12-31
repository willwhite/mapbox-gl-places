// Opening hours: parse OSM-style strings and work out open/closed status.
// Pure functions apart from nowIn (reads the clock); no DOM.

export const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** [startMinute, endMinute]; end <= start means the span runs past midnight. */
export type Span = [number, number];
/** Index 0 = Monday. */
export type Week = Span[][];
/** day: 0 = Monday; minutes since local midnight. */
export interface LocalTime { day: number; minutes: number }
export interface HoursStatus { open: boolean; text: string }

const DAY_RULE = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)\s+(.+)$/;

/** Returns null when the string can't be parsed, so callers can show it raw. */
export function parseHours(str: string | null | undefined): Week | null {
  if (!str) return null;
  if (/^\s*24\/7\s*$/.test(str)) return Array.from({ length: 7 }, () => [[0, 1440] as Span]);
  const week: Week = Array.from({ length: 7 }, () => []);
  for (const raw of str.split(';')) {
    const rule = raw.trim();
    if (!rule) continue;
    if (/^(PH|SH)\b/.test(rule)) continue; // holidays: not modelled
    const m = rule.match(DAY_RULE);
    if (!m) return null;
    const days = expandDays(m[1]);
    const times = m[2].trim();
    if (/^(off|closed)$/i.test(times)) { days.forEach((d) => { week[d] = []; }); continue; }
    const spans: Span[] = [];
    for (const t of times.split(',')) {
      const tm = t.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (!tm) return null;
      spans.push([+tm[1] * 60 + +tm[2], +tm[3] * 60 + +tm[4]]);
    }
    days.forEach((d) => { week[d] = spans; });
  }
  return week;
}

function expandDays(expr: string): number[] {
  const out: number[] = [];
  const idx = (s: string) => DAY_CODES.indexOf(s.trim() as (typeof DAY_CODES)[number]);
  for (const part of expr.split(',')) {
    const [a, b] = part.split('-').map(idx);
    if (b === undefined) { out.push(a); continue; }
    for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === b) break; } // allows Sa-Mo
  }
  return out;
}

export function hoursStatus(week: Week, { day, minutes }: LocalTime): HoursStatus {
  const prev = (day + 6) % 7;
  for (const [s, e] of week[prev]) {
    if (e <= s && minutes < e) return { open: true, text: `Open until ${fmtTime(e)}` };
  }
  for (const [s, e] of week[day]) {
    if (s === 0 && e === 1440 && week[(day + 1) % 7].some(([s2]) => s2 === 0)) return { open: true, text: 'Open 24 hours' };
    const inside = e > s ? minutes >= s && minutes < e : minutes >= s;
    if (inside) return { open: true, text: `Open until ${fmtTime(e)}` };
  }
  const later = week[day].filter(([s]) => s > minutes).sort((a, b) => a[0] - b[0])[0];
  if (later) return { open: false, text: `Closed, opens at ${fmtTime(later[0])}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const first = [...week[d]].sort((a, b) => a[0] - b[0])[0];
    if (first) return { open: false, text: `Closed, opens ${i === 1 ? 'tomorrow' : DAY_SHORT[d]} at ${fmtTime(first[0])}` };
  }
  return { open: false, text: 'Closed' };
}

/** Current day and minute in an IANA time zone; falls back to the device's zone. */
export function nowIn(timeZone: string | undefined, date: Date = new Date()): LocalTime {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)!.value;
    return { day: DAY_SHORT.indexOf(get('weekday') as (typeof DAY_SHORT)[number]), minutes: (+get('hour') % 24) * 60 + +get('minute') };
  } catch {
    return { day: (date.getDay() + 6) % 7, minutes: date.getHours() * 60 + date.getMinutes() };
  }
}

export function fmtTime(mins: number, locale?: string): string {
  const m = ((mins % 1440) + 1440) % 1440;
  return new Date(Date.UTC(2000, 0, 1, Math.floor(m / 60), m % 60))
    .toLocaleTimeString(locale ?? [], { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}
