// Search Box /forward, used to find the Places id of a POI whose tile has none
// (official Standard today).
import { bboxAround } from '../logic/geo.ts';
import type { Candidate } from '../logic/match.ts';
import { ApiError } from './errors.ts';

export const SEARCH_URL = 'https://api.mapbox.com/search/searchbox/v1/forward';

/** Half-width of the search box around the POI, in metres. */
export const SEARCH_RADIUS = 300;

export interface SearchResult {
  candidates: Candidate[];
  /** ISO 3166-1 alpha-2 country of the results, if any came back. */
  countryCode: string | null;
}

export interface SearchClientOptions {
  token: () => string | null | undefined;
  onRequest?: ((e: { api: 'search'; q: string }) => void) | null;
}

interface SearchFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    mapbox_id?: string;
    name?: string;
    maki?: string;
    context?: { country?: { country_code?: string } };
  };
}

export class SearchClient {
  private options: SearchClientOptions;
  constructor(options: SearchClientOptions) {
    this.options = options;
  }

  /** POIs named like `name` near `coordinates`, in `language` (e.g. "fi,sv,en"). */
  async forward(name: string, coordinates: [number, number], language: string): Promise<SearchResult> {
    this.options.onRequest?.({ api: 'search', q: name });
    const [lng, lat] = coordinates;
    const params = new URLSearchParams({
      q: name,
      proximity: `${lng},${lat}`,
      bbox: bboxAround(coordinates, SEARCH_RADIUS).map((n) => n.toFixed(6)).join(','),
      types: 'poi',
      limit: '10',
      language,
      access_token: this.options.token() ?? '',
    });
    const res = await fetch(`${SEARCH_URL}?${params}`);
    if (!res.ok) throw new ApiError('search', res.status);
    const body = (await res.json()) as { features?: SearchFeature[] };
    const features = body.features ?? [];
    const candidates: Candidate[] = [];
    for (const f of features) {
      const p = f.properties;
      const c = f.geometry?.coordinates;
      if (!p?.mapbox_id || !p.name || !c) continue;
      candidates.push({ mapboxId: p.mapbox_id, name: p.name, maki: p.maki, coordinates: [c[0], c[1]] });
    }
    const countryCode = features.find((f) => f.properties?.context?.country?.country_code)
      ?.properties?.context?.country?.country_code ?? null;
    return { candidates, countryCode };
  }
}
