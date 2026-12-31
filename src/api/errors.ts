export type ApiName = 'places' | 'search' | 'matrix';

/** A Mapbox API answered with a non-2xx status. */
export class ApiError extends Error {
  api: ApiName;
  status: number;
  constructor(api: ApiName, status: number) {
    super(`${api} API responded ${status}`);
    this.name = 'ApiError';
    this.api = api;
    this.status = status;
  }
}
