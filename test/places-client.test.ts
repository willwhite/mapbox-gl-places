import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlacesClient, PLACES_URL } from '../src/api/places-client.ts';
import { ApiError } from '../src/api/errors.ts';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stubFetch(...responses: Response[]) {
  const fetch = vi.fn();
  for (const r of responses) fetch.mockResolvedValueOnce(r);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlacesClient', () => {
  it('builds the details URL and requests every time', async () => {
    const body = { mapbox_id: 'a', name: 'A' };
    const fetch = stubFetch(jsonResponse(body), jsonResponse(body), jsonResponse(body));
    const onRequest = vi.fn();
    const client = new PlacesClient({ token: () => 'pk.test', onRequest });

    await Promise.all([client.get('a'), client.get('a')]);
    await expect(client.get('a')).resolves.toEqual(body);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledWith(`${PLACES_URL}a?access_token=pk.test`);
    expect(onRequest).toHaveBeenCalledTimes(3);
    expect(onRequest).toHaveBeenLastCalledWith({ api: 'places', id: 'a' });
  });

  it('throws PlacesApiError with the status, and the next call tries again', async () => {
    const fetch = stubFetch(jsonResponse({ message: 'Quota Exceeded' }, 429), jsonResponse({ mapbox_id: 'b' }));
    const client = new PlacesClient({ token: () => 'pk.test' });

    const err = await client.get('b').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    await expect(client.get('b')).resolves.toEqual({ mapbox_id: 'b' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('encodes ids', async () => {
    const fetch = stubFetch(jsonResponse({}));
    await new PlacesClient({ token: () => 't' }).get('a/b c');
    expect(fetch).toHaveBeenCalledWith(`${PLACES_URL}a%2Fb%20c?access_token=t`);
  });
});
