import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlacesClient, PLACES_URL } from '../src/api/places-client.ts';
import { SearchClient, SEARCH_URL } from '../src/api/search-client.ts';
import { ApiError } from '../src/api/errors.ts';
import { PlaceResolver } from '../src/poi/resolve.ts';
import type { PoiHit } from '../src/poi/source.ts';

const HELSINKI: [number, number] = [24.93383, 60.16922];
/** A Places POI id, as Search Box and the tiles give it: base64url of urn:mbxpoi:… */
const poiId = (name: string) => Buffer.from(`urn:mbxpoi:${name}`).toString('base64url');
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const searchBody = (names: string[], country = 'fi', id = poiId) => ({
  features: names.map((name, i) => ({
    geometry: { coordinates: [HELSINKI[0] + i * 1e-5, HELSINKI[1]] },
    properties: { name, mapbox_id: id(name), maki: 'religious-christian', context: { country: { country_code: country } } },
  })),
});

// Routes fetch by URL: Search Box answers come from `search` in order, Details echo the id.
function stubApis(search: unknown[]) {
  const calls: string[] = [];
  const fetch = vi.fn(async (url: string) => {
    calls.push(url);
    if (url.startsWith(SEARCH_URL)) return json(search.shift() ?? { features: [] });
    if (url.startsWith(PLACES_URL)) {
      const id = decodeURIComponent(url.slice(PLACES_URL.length).split('?')[0]);
      return json({ mapbox_id: id, name: id });
    }
    return json({}, 404);
  });
  vi.stubGlobal('fetch', fetch);
  return calls;
}

const hit = (props: Record<string, unknown>): PoiHit =>
  ({ mapboxId: (props.mapbox_id as string) ?? null, properties: props, coordinates: HELSINKI, feature: {} });

function resolver(language?: string) {
  const token = () => 'pk.test';
  return new PlaceResolver({ places: new PlacesClient({ token }), search: new SearchClient({ token }), language });
}

afterEach(() => vi.unstubAllGlobals());

describe('PlaceResolver', () => {
  it('uses the tile mapbox_id directly, with no search', async () => {
    const calls = stubApis([]);
    const r = await resolver().resolve(hit({ group: 'poi', name: 'Cafe', mapbox_id: 'abc' }));
    expect(r).toMatchObject({ via: 'tile', mapboxId: 'abc' });
    expect(calls).toHaveLength(1);
    expect(calls[0].startsWith(PLACES_URL)).toBe(true);
  });

  it('finds a POI without an id through Search Box, then Details', async () => {
    const calls = stubApis([searchBody(['Kampin kappeli'])]);
    const r = await resolver().resolve(hit({ group: 'poi', name: 'Kampin kappeli' }));
    expect(r).toMatchObject({ via: 'search', mapboxId: poiId('Kampin kappeli') });
    expect(r.match?.rule).toBe('exact');
    expect(calls.map((u) => u.split('?')[0])).toEqual([SEARCH_URL, `${PLACES_URL}${poiId('Kampin kappeli')}`]);
    const q = new URL(calls[0]).searchParams;
    expect(q.get('types')).toBe('poi');
    expect(q.get('language')).toBe('en');
    expect(q.get('proximity')).toBe(HELSINKI.join(','));
  });

  it('retries once in the local language when English misses', async () => {
    const calls = stubApis([searchBody(['Kamppi Chapel']), searchBody(['Kampin kappeli'])]);
    const r = await resolver().resolve(hit({ group: 'poi', name: 'Kampin kappeli' }));
    expect(r.via).toBe('search');
    expect(calls.filter((u) => u.startsWith(SEARCH_URL)).map((u) => new URL(u).searchParams.get('language')))
      .toEqual(['en', 'fi,sv,en']);

  });

  it('remembers the country, so the next search starts in the local language', async () => {
    const calls = stubApis([searchBody(['Kamppi Chapel']), searchBody(['Kampin kappeli']), searchBody(['Hotelli Torni'])]);
    const res = resolver();
    await res.resolve(hit({ group: 'poi', name: 'Kampin kappeli' }));
    await res.resolve(hit({ group: 'poi', name: 'Hotelli Torni' }));
    const langs = calls.filter((u) => u.startsWith(SEARCH_URL)).map((u) => new URL(u).searchParams.get('language'));
    expect(langs).toEqual(['en', 'fi,sv,en', 'fi,sv,en']);
  });

  it('gives up without a confident match: no Details request', async () => {
    const calls = stubApis([searchBody(['Something Else'], 'us')]);
    const r = await resolver().resolve(hit({ group: 'poi', name: 'Besfren Beauty' }));
    expect(r).toEqual({ place: null, mapboxId: null, via: 'none' });
    expect(calls).toHaveLength(1); // US: English already asked, no retry
  });

  it('shows no details when the match is a Search Box id that Places rejects', async () => {
    // Stockmann, Helsinki: the exact match is urn:mbxret:…, and the other
    // results are shops inside the store. Details would answer 422, and a
    // weaker match would be the wrong place.
    const retId = (name: string) => Buffer.from(`urn:mbxret:${name}`).toString('base64url');
    const body = searchBody(['Stockmann'], 'fi', retId);
    body.features.push(...searchBody(['Samsonite - Stockmann']).features);
    const calls = stubApis([body]);
    const r = await resolver().resolve(hit({ group: 'poi', name: 'Stockmann' }));
    expect(r).toMatchObject({ place: null, mapboxId: null, via: 'none' });
    expect(r.match?.candidate.name).toBe('Stockmann');
    expect(calls.filter((u) => u.startsWith(PLACES_URL))).toHaveLength(0);
  });

  it('uses a fixed language and never retries', async () => {
    const calls = stubApis([searchBody(['Nope'])]);
    await resolver('fr').resolve(hit({ group: 'poi', name: 'Chez Léon' }));
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]).searchParams.get('language')).toBe('fr');
  });

  it('surfaces API errors with the API name and status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ message: 'Unauthorized' }, 401)));
    const err = await resolver().resolve(hit({ group: 'poi', name: 'Cafe' })).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ api: 'search', status: 401 });
  });
});
