import type { PoiProperties } from '../types.ts';

/** A clicked or hovered place POI from Standard's `poi` featureset. */
export interface PoiHit {
  /** From the tile when the style exposes it; otherwise found through Search Box. */
  mapboxId: string | null;
  properties: PoiProperties;
  coordinates: [number, number];
  /** The GL feature, for feature-state. Opaque to the card. */
  feature: unknown;
}

export interface PoiSourceEvents {
  enter(hit: PoiHit): void;
  leave(): void;
  click(hit: PoiHit): void;
  /** A click that didn't land on a place POI. */
  blankClick(): void;
}

/**
 * A pin the plugin draws itself for a place no drawn POI matches, through the
 * same copy as a highlight. Its icon is the place's category, as a maki name
 * (`clothing_store` → `clothing-store`), or Standard's plain marker when the
 * sprite has no such icon. It has no GL feature behind it, so nothing to hide
 * or give feature-state; the copy reads the properties a tile would have.
 */
export function pinHit(mapboxId: string, name: string, coordinates: [number, number], category?: string): PoiHit {
  const tile: Record<string, unknown> = { name, maki: 'marker', sizerank: 16 };
  if (category) tile.maki_beta = category.replace(/_/g, '-');
  return {
    mapboxId,
    properties: { name, maki: 'marker' },
    coordinates,
    feature: { pin: true, namespace: 'pin', id: mapboxId, _vectorTileFeature: { properties: tile } },
  };
}

export function isPin(hit: PoiHit): boolean {
  return (hit.feature as { pin?: boolean } | null)?.pin === true;
}
