// Card bodies: what the tile knows while loading, the place itself, and the
// cases where there's nothing to show. Plain functions over DOM helpers.
import { ApiError } from '../api/errors.ts';
import { contributeUrl } from '../logic/contribute.ts';
import { hoursStatus, nowIn, parseHours } from '../logic/hours.ts';
import type { Place, PoiProperties } from '../types.ts';
import { h, humanize, ICONS, row, safeUrl } from './dom.ts';
import { busyness } from './sections/busyness.ts';
import { hoursTable } from './sections/hours.ts';

export interface CardContext {
  headingId: string;
  attributes: [string, string][];
  maxAttributes: number;
  token: () => string | null | undefined;
  /** The mini map for a place, when the `miniMap` option is on and there's room. */
  miniMap?: ((place: Place) => HTMLElement | null) | null;
}

/** Where the place is, and its Places id if known, for the footer links. */
export interface CardTarget {
  mapboxId: string | null;
  coordinates: [number, number] | null;
}

const tileName = (props: PoiProperties) => props.name_en || props.name;
const tileSubtitle = (props: PoiProperties) =>
  [humanize(props.sub_category || props.category || props.class)].filter(Boolean);

function header(ctx: CardContext, name: string | undefined, subtitle: string[]): HTMLElement {
  return h('header', { class: 'mbx-poi-head' },
    h('h2', { id: ctx.headingId, class: 'mbx-poi-name' }, name || 'Unnamed place'),
    subtitle.length ? h('p', { class: 'mbx-poi-sub' }, subtitle.map((s) => h('span', null, s))) : null,
  );
}

function footer(ctx: CardContext, name: string | undefined, target: CardTarget, credit: boolean): HTMLElement {
  const edit = target.coordinates
    ? h('a', {
        href: contributeUrl({ name, mapboxId: target.mapboxId, coordinates: target.coordinates, accessToken: ctx.token() }),
        target: '_blank', rel: 'noopener nofollow',
      }, 'Suggest an edit')
    : null;
  return h('p', { class: 'mbx-poi-credit' },
    credit ? h('a', { href: 'https://www.mapbox.com/places', target: '_blank', rel: 'noopener' }, '© Mapbox Places') : null,
    edit,
  );
}

export function loadingBody(ctx: CardContext, props: PoiProperties): HTMLElement {
  return h('div', { class: 'mbx-poi-content', 'aria-busy': 'true' },
    header(ctx, tileName(props) || 'Loading…', tileSubtitle(props)),
    h('div', { class: 'mbx-poi-skeleton' }, h('span'), h('span'), h('span')),
  );
}

/** Search Box found no confident match for a POI without an id. */
export function noMatchBody(ctx: CardContext, props: PoiProperties, target: CardTarget): HTMLElement {
  return h('div', { class: 'mbx-poi-content' },
    header(ctx, tileName(props), tileSubtitle(props)),
    h('p', { class: 'mbx-poi-note' }, 'No details found for this place.'),
    footer(ctx, tileName(props), target, false),
  );
}

export function errorBody(ctx: CardContext, props: PoiProperties, err: unknown, target: CardTarget): HTMLElement {
  const status = err instanceof ApiError ? err.status : 0;
  const api = err instanceof ApiError && err.api === 'search' ? 'Search Box' : 'Places';
  const messages: Record<number, string> = {
    401: `This access token can’t use the ${api} API. Check the token’s scopes.`,
    403: `This access token isn’t allowed to use the ${api} API here. Check its URL restrictions.`,
    404: 'No place details are available for this POI yet.',
    429: 'Too many requests. Try again in a moment.',
  };
  // Only a request that never got an answer is a connection problem.
  const fallback = status === 0
    ? 'Place details couldn’t be loaded. Check your connection and select the place again.'
    : status >= 500
      ? `The ${api} API had a problem (error ${status}). Try again in a moment.`
      : `The ${api} API couldn’t look up this place (error ${status}).`;
  const isAboutThePlace = status === 404 || (status >= 400 && status < 500 && !messages[status]);
  return h('div', { class: 'mbx-poi-content' },
    header(ctx, tileName(props), tileSubtitle(props)),
    h('p', { class: 'mbx-poi-note' }, messages[status] || fallback),
    isAboutThePlace ? footer(ctx, tileName(props), target, false) : null,
  );
}

export function placeBody(ctx: CardContext, place: Place, props: PoiProperties, target: CardTarget): HTMLElement {
  const attrs = place.attributes || {};
  const now = nowIn(place.telemetry?.tags?.timezone);
  const week = parseHours(place.opening_hours);

  const subtitle = [humanize(props.sub_category || place.primary_category), attrs.price_level].filter(Boolean) as string[];

  let status: HTMLElement | null = null;
  if (place.permanently_closed) {
    status = h('p', { class: 'mbx-poi-status is-closed' }, 'Permanently closed');
  } else if (week) {
    const s = hoursStatus(week, now);
    status = h('p', { class: `mbx-poi-status ${s.open ? 'is-open' : 'is-closed'}` }, s.text);
  }

  const photos = (place.photos || []).map((p) => safeUrl(p.url)).filter((u): u is string => !!u).slice(0, 8);
  const photoStrip = photos.length
    ? h('div', { class: 'mbx-poi-photos' }, photos.map((src) =>
        h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e: Event) => (e.target as HTMLElement).remove() })))
    : null;

  const rows: HTMLElement[] = [];
  if (place.full_address) rows.push(row(ICONS.address, place.full_address));
  if (place.phone) rows.push(row(ICONS.phone, h('a', { href: `tel:${place.phone.replace(/[^\d+]/g, '')}` }, place.phone)));
  const site = safeUrl(place.website);
  if (site) rows.push(row(ICONS.web, h('a', { href: site, target: '_blank', rel: 'noopener' }, new URL(site).hostname.replace(/^www\./, ''))));
  if (!week && place.opening_hours) rows.push(row(null, place.opening_hours));

  const chips = ctx.attributes
    .filter(([key]) => attrs[key] === true)
    .slice(0, ctx.maxAttributes)
    .map(([, label]) => h('li', null, label));

  const name = place.name || props.name;
  return h('div', { class: 'mbx-poi-content' },
    header(ctx, name, subtitle),
    status,
    ctx.miniMap?.(place) ?? null,
    photoStrip,
    rows.length ? h('ul', { class: 'mbx-poi-rows' }, rows) : null,
    week ? hoursTable(week, now.day) : null,
    busyness(place.telemetry, now),
    chips.length ? h('ul', { class: 'mbx-poi-chips', 'aria-label': 'Amenities' }, chips) : null,
    footer(ctx, name, target, true),
  );
}
