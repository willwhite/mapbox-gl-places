// Pure helpers for deciding what a POI feature is. No DOM, no GL.
import type { PoiProperties } from '../types.ts';

export type PoiKind =
  /** A place with a mapbox_id: Details straight away. */
  | 'with-id'
  /**
   * A `group: 'poi'` feature without mapbox_id: official Standard today, or an
   * area without Places coverage. Found through Search Box instead.
   */
  | 'without-id'
  /** Transit, airport, natural point, or anything else that isn't a place: ignored. */
  | 'other';

export function classifyPoi(props: PoiProperties | null | undefined): PoiKind {
  if (typeof props?.mapbox_id === 'string' && props.mapbox_id) return 'with-id';
  if (props?.group === 'poi') return 'without-id';
  return 'other';
}

/**
 * Which import holds Standard: the one with a `poi` featureset, preferring
 * `basemap`, the id GL gives Standard when it's the map's style URL. Null when
 * no import has one.
 */
export function pickStandardImport(importIds: readonly string[], hasPoi: (importId: string) => boolean): string | null {
  if (importIds.includes('basemap') && hasPoi('basemap')) return 'basemap';
  return importIds.find((id) => id !== 'basemap' && hasPoi(id)) ?? null;
}
