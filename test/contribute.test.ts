import { describe, expect, it } from 'vitest';
import { contributeUrl, CONTRIBUTE_URL } from '../src/logic/contribute.ts';

describe('contributeUrl', () => {
  it('searches for the place at its location, with the token', () => {
    expect(contributeUrl({ name: 'Reima Forum', mapboxId: 'dXJuOm1ieHBvaTo0', coordinates: [24.938357323, 60.169640821], accessToken: 'pk.test' }))
      .toBe(`${CONTRIBUTE_URL}#/results?q=Reima+Forum&mapbox_id=dXJuOm1ieHBvaTo0&l=18/60.16964/24.93836&access_token=pk.test`);
  });

  it('encodes the name', () => {
    const url = contributeUrl({ name: 'Café & Bar #1', coordinates: [0, 0] });
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('q')).toBe('Café & Bar #1');
    expect(params.get('access_token')).toBeNull();
  });

  it('falls back to the location alone without a name', () => {
    expect(contributeUrl({ mapboxId: 'abc', coordinates: [4.35, 50.85], zoom: 17 })).toBe(`${CONTRIBUTE_URL}#/?mapbox_id=abc&l=17/50.85/4.35`);
  });
});
