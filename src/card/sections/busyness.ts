import { h } from '../dom.ts';
import { DAY_NAMES, fmtTime, type LocalTime } from '../../logic/hours.ts';
import type { Place } from '../../types.ts';

const TELEMETRY_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Typical busyness by hour for today, from telemetry.activity_score. */
export function busyness(telemetry: Place['telemetry'], now: LocalTime): HTMLElement | null {
  const scores = telemetry?.activity_score?.[TELEMETRY_DAYS[now.day]];
  if (!Array.isArray(scores) || !scores.some((v) => v > 0)) return null;
  const hour = Math.floor(now.minutes / 60);
  const peak = scores.indexOf(Math.max(...scores));
  return h('div', { class: 'mbx-poi-busy' },
    h('p', { class: 'mbx-poi-busy-label' }, `Usually busiest around ${fmtTime(peak * 60)} today`),
    h('div', { class: 'mbx-poi-bars', role: 'img', 'aria-label': `Typical busyness by hour for ${DAY_NAMES[now.day]}` },
      scores.map((v, i) => h('span', { class: i === hour ? 'is-now' : null, style: `height:${Math.max(v, 3)}%` })))
  );
}
