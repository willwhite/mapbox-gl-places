// From a clicked tile POI to Places data: by its mapbox_id when the tile has
// one, otherwise by a Search Box match.
import type { PlacesClient } from '../api/places-client.ts';
import type { SearchClient } from '../api/search-client.ts';
import { searchLanguage } from '../logic/language.ts';
import { isPlacesId, pickMatch, type Match } from '../logic/match.ts';
import type { Place } from '../types.ts';
import type { PoiHit } from './source.ts';

export type Via = 'tile' | 'search' | 'none';

export interface Resolved {
  place: Place | null;
  mapboxId: string | null;
  via: Via;
  /** How the Search Box result was chosen, when via is 'search'. */
  match?: Match;
}

export interface ResolverOptions {
  places: PlacesClient;
  search: SearchClient | null;
  /** Fixed Search Box language; otherwise guessed from the results' country. */
  language?: string | null;
}

export class PlaceResolver {
  private options: ResolverOptions;
  /** Country of the last Search Box results, kept for the session. */
  private country: string | null = null;

  constructor(options: ResolverOptions) {
    this.options = options;
  }

  async resolve(hit: PoiHit): Promise<Resolved> {
    if (hit.mapboxId) {
      return { place: await this.options.places.get(hit.mapboxId), mapboxId: hit.mapboxId, via: 'tile' };
    }
    const match = await this.find(hit);
    if (!match) return { place: null, mapboxId: null, via: 'none' };
    const id = match.candidate.mapboxId;
    // Search Box also returns places from other sources, with ids Places
    // Details rejects (422). The match is still the right place, so don't
    // fall back to a weaker match (that would be a shop inside a department
    // store); there are just no details to show.
    if (!isPlacesId(id)) return { place: null, mapboxId: null, via: 'none', match };
    return { place: await this.options.places.get(id), mapboxId: id, via: 'search', match };
  }

  private async find(hit: PoiHit): Promise<Match | null> {
    const search = this.options.search;
    const name = hit.properties.name;
    if (!search || !name) return null;
    const tile = { name, maki: hit.properties.maki, coordinates: hit.coordinates };

    const fixed = this.options.language;
    const lang = fixed || searchLanguage(this.country);
    const first = await search.forward(name, hit.coordinates, lang);
    if (first.countryCode) this.country = first.countryCode;
    const match = pickMatch(tile, first.candidates);
    if (match || fixed) return match;

    // Names in the tile are local. If the first answer revealed a country whose
    // language we didn't ask for, try once more in it.
    const retryLang = searchLanguage(this.country);
    if (retryLang === lang) return null;
    const second = await search.forward(name, hit.coordinates, retryLang);
    return pickMatch(tile, second.candidates);
  }
}
