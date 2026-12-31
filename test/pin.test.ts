import { describe, expect, it } from 'vitest';
import { isPin, pinHit } from '../src/poi/source.ts';

describe('pinHit', () => {
  it('uses the category as the icon, with the marker as fallback', () => {
    const hit = pinHit('id1', 'Intersport', [24.94, 60.17], 'clothing_store');
    const tile = (hit.feature as { _vectorTileFeature: { properties: Record<string, unknown> } })._vectorTileFeature.properties;
    expect(tile).toMatchObject({ name: 'Intersport', maki: 'marker', maki_beta: 'clothing-store' });
    expect(hit.coordinates).toEqual([24.94, 60.17]);
    expect(isPin(hit)).toBe(true);
  });

  it('is just the marker without a category', () => {
    const hit = pinHit('id1', 'X', [0, 0]);
    const tile = (hit.feature as { _vectorTileFeature: { properties: Record<string, unknown> } })._vectorTileFeature.properties;
    expect(tile.maki_beta).toBeUndefined();
  });

  it('is not a pin for a drawn POI', () => {
    expect(isPin({ mapboxId: null, properties: {}, coordinates: [0, 0], feature: { id: 1 } })).toBe(false);
  });
});
