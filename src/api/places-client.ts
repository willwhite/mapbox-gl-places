import type { Place } from '../types.ts';
import { ApiError } from './errors.ts';

export const PLACES_URL = 'https://api.mapbox.com/places/v1/details/retrieve/';

export interface PlacesClientOptions {
  token: () => string | null | undefined;
  onRequest?: ((e: { api: 'places'; id: string }) => void) | null;
}

/** Places Details: one request per call. */
export class PlacesClient {
  private options: PlacesClientOptions;
  constructor(options: PlacesClientOptions) {
    this.options = options;
  }

  get(id: string): Promise<Place> {
    this.options.onRequest?.({ api: 'places', id });
    const url = `${PLACES_URL}${encodeURIComponent(id)}?access_token=${encodeURIComponent(this.options.token() ?? '')}`;
    return fetch(url).then((res) => {
      if (!res.ok) throw new ApiError('places', res.status);
      return res.json() as Promise<Place>;
    });
  }
}
