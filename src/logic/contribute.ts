export const CONTRIBUTE_URL = 'https://labs.mapbox.com/contribute/';

/**
 * A link to Mapbox's "Improve this map" app for one place, built the way
 * GL JS builds its attribution "Improve this map" link: the location goes in
 * `l` as zoom/lat/lng, and `access_token` lets the app credit the account.
 * The app has no parameter for a mapbox_id, so the place's name goes in `q`:
 * it opens a search with this place as the first result, one click from its
 * "Suggest an edit" form. `mapbox_id` is passed too, for the app to read once
 * it supports it; today it ignores it.
 */
export function contributeUrl(opts: {
  name?: string | null;
  mapboxId?: string | null;
  coordinates: [number, number];
  accessToken?: string | null;
  zoom?: number;
}): string {
  const [lng, lat] = opts.coordinates;
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  const params = new URLSearchParams();
  if (opts.name) params.set('q', opts.name);
  if (opts.mapboxId) params.set('mapbox_id', opts.mapboxId);
  params.set('l', `${opts.zoom ?? 18}/${round(lat)}/${round(lng)}`);
  if (opts.accessToken) params.set('access_token', opts.accessToken);
  const route = opts.name ? 'results' : '';
  return `${CONTRIBUTE_URL}#/${route}?${params.toString().replace(/%2F/gi, '/')}`;
}
