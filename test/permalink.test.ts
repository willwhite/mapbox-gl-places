import { describe, expect, it } from 'vitest';
import type { Map as MapboxMap } from 'mapbox-gl';
import { MapboxPlaces } from '../src/places.ts';

// Only checkHash runs: it's the first thing onAdd does, before any DOM.
const check = (places: MapboxPlaces, hash: { _hashName?: string } | undefined) =>
  (places as unknown as { checkHash(map: MapboxMap): void }).checkHash({ _hash: hash } as unknown as MapboxMap);

describe('permalink and the map hash', () => {
  it('throws with an unnamed hash', () => {
    expect(() => check(new MapboxPlaces({ permalink: true }), {})).toThrow(/hash: 'map'/);
  });
  it('throws when both use the same name', () => {
    expect(() => check(new MapboxPlaces({ permalink: 'map' }), { _hashName: 'map' })).toThrow(/both use 'map'/);
  });
  it('allows a named hash, or no hash', () => {
    expect(() => check(new MapboxPlaces({ permalink: true }), { _hashName: 'map' })).not.toThrow();
    expect(() => check(new MapboxPlaces({ permalink: true }), undefined)).not.toThrow();
  });
  it('ignores the hash when permalink is off, the default', () => {
    expect(() => check(new MapboxPlaces(), {})).not.toThrow();
    expect(() => check(new MapboxPlaces({ permalink: false }), {})).not.toThrow();
  });
});
