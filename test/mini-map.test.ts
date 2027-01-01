import { describe, expect, it } from 'vitest';
import { miniMapPoints } from '../src/card/mini-map.ts';
import type { Place } from '../src/types.ts';

// Trimmed from the Details response for Intersport, Helsinki.
const intersport: Place = {
  mapbox_id: 'dXJuOm1ieHBvaTo2NzI2ODEyNy1jNzUyLTQ2MDMtOWMwYy1mMDU5ODI5MDc0ZjQ',
  name: 'Intersport',
  coordinates: {
    latitude: 60.16938234,
    longitude: 24.93828078,
    routable_points: [
      { name: 'driving', latitude: 60.16972502019512, longitude: 24.9385025142439 },
      { name: 'walking', latitude: 60.169637, longitude: 24.938421 },
    ],
  },
  building: { mapbox_id: '24c9b583-5da7-54de-ac83-acf5a82bac8c', osm_building_id: '289767497', mapbox_standard_id: '289767497' },
};

describe('miniMapPoints', () => {
  it('takes the place, its access points and its building from Details', () => {
    expect(miniMapPoints(intersport)).toEqual({
      place: [24.93828078, 60.16938234],
      walking: [24.938421, 60.169637],
      driving: [24.9385025142439, 60.16972502019512],
      buildingId: 289767497,
    });
  });

  it('leaves out access points that are missing or malformed', () => {
    const p = miniMapPoints({
      ...intersport,
      coordinates: { ...intersport.coordinates!, routable_points: [{ name: 'driving', latitude: Number.NaN, longitude: 1 }] },
    });
    expect(p?.walking).toBeNull();
    expect(p?.driving).toBeNull();
  });

  it('keeps a building id that is not numeric as a string', () => {
    expect(miniMapPoints({ ...intersport, building: { mapbox_standard_id: 'b-12' } })?.buildingId).toBe('b-12');
    expect(miniMapPoints({ ...intersport, building: { mapbox_standard_id: 42 } })?.buildingId).toBe(42);
    expect(miniMapPoints({ ...intersport, building: null })?.buildingId).toBeNull();
  });

  it('is null without coordinates', () => {
    expect(miniMapPoints({ mapbox_id: 'x' })).toBeNull();
    expect(miniMapPoints({ mapbox_id: 'x', coordinates: { latitude: 91, longitude: 0 } })).toBeNull();
  });
});
