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
