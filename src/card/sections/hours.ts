import { h } from '../dom.ts';
import { DAY_NAMES, fmtTime, type Week } from '../../logic/hours.ts';

export function hoursTable(week: Week, today: number): HTMLElement {
  const rows = DAY_NAMES.map((name, d) =>
    h('tr', { class: d === today ? 'is-today' : null },
      h('th', { scope: 'row' }, name),
      h('td', null, week[d].length ? week[d].map(([s, e]) => `${fmtTime(s)}–${fmtTime(e)}`).join(', ') : 'Closed')
    ));
  return h('details', { class: 'mbx-poi-hours' }, h('summary', null, 'Opening hours'), h('table', null, h('tbody', null, rows)));
}
