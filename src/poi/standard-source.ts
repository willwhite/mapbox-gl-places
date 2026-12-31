// Place POIs from Standard's `poi` featureset, via addInteraction. Works with
// or without mapbox_id in the featureset: POIs without one are found through
// Search Box by the caller.
import type { Map as MapboxMap } from 'mapbox-gl';
import { classifyPoi, pickStandardImport } from '../logic/poi.ts';
import type { PoiProperties } from '../types.ts';
import type { PoiHit, PoiSourceEvents } from './source.ts';

export type FeaturesetTarget = { featuresetId: string; importId?: string };

type InteractionFeature = {
  properties: PoiProperties;
  geometry: GeoJSON.Geometry;
};

let instances = 0;

export class StandardSource {
  private map: MapboxMap | null = null;
  private ids: string[] = [];
  private target: FeaturesetTarget;
  /**
   * True once any POI in this style carried a mapbox_id: the style exposes ids
   * (Standard once it ships them), and so it also
   * draws the highlight feature-states we ask for alongside.
   */
  stylesExposeIds = false;

  constructor(target: FeaturesetTarget) {
    this.target = target;
    this.onStyleLoad = this.onStyleLoad.bind(this);
  }

  attach(map: MapboxMap, events: PoiSourceEvents): void {
    this.map = map;
    map.on('style.load', this.onStyleLoad);
    const prefix = `mbx-places-${++instances}`;
    const target = this.target;
    const add = (id: string, spec: Parameters<MapboxMap['addInteraction']>[1]) => {
      map.addInteraction(`${prefix}-${id}`, spec);
      this.ids.push(`${prefix}-${id}`);
    };

    // Returning false lets the event fall through: to the blank-map click below,
    // or to other interactions the developer added.
    add('click', { type: 'click', target, handler: (e) => {
      const hit = this.toHit(e.feature as unknown as InteractionFeature, e.feature);
      if (!hit) return false;
      events.click(hit);
      return true;
    } });
    add('enter', { type: 'mouseenter', target, handler: (e) => {
      const hit = this.toHit(e.feature as unknown as InteractionFeature, e.feature);
      if (!hit) return false;
      map.getCanvas().style.cursor = 'pointer';
      events.enter(hit);
      return true;
    } });
    add('leave', { type: 'mouseleave', target, handler: () => {
      map.getCanvas().style.cursor = '';
      events.leave();
      return false;
    } });
    // No target: runs only when no targeted interaction handled the click.
    add('blank', { type: 'click', handler: () => { events.blankClick(); return false; } });
  }

  detach(): void {
    const map = this.map;
    if (!map) return;
    for (const id of this.ids) {
      try { map.removeInteraction(id); } catch { /* style gone */ }
    }
    this.ids = [];
    map.off('style.load', this.onStyleLoad);
    map.getCanvas().style.cursor = '';
    this.map = null;
  }

  setState(hit: PoiHit, key: string, value: boolean): void {
    try {
      this.map?.setFeatureState(hit.feature as Parameters<MapboxMap['setFeatureState']>[0], { [key]: value });
    } catch { /* feature gone: styling is optional */ }
  }

  /** Rendered place POIs right now, for marking recently viewed places. */
  rendered(): PoiHit[] {
    const map = this.map;
    if (!map) return [];
    const features = map.queryRenderedFeatures({ target: this.target } as never) as unknown as (InteractionFeature & object)[];
    return features.map((f) => this.toHit(f, f)).filter((h): h is PoiHit => !!h);
  }

  private onStyleLoad(): void {
    this.stylesExposeIds = false; // a new style may differ
  }

  private toHit(f: InteractionFeature | undefined, feature: unknown): PoiHit | null {
    const kind = classifyPoi(f?.properties);
    if (kind === 'other' || f?.geometry.type !== 'Point') return null;
    if (kind === 'with-id') this.stylesExposeIds = true;
    return {
      mapboxId: kind === 'with-id' ? f.properties.mapbox_id! : null,
      properties: f.properties,
      coordinates: f.geometry.coordinates as [number, number],
      feature,
    };
  }
}

/** The id of the import that holds Standard on this map, or null. Call once the style has loaded. */
export function findStandardImport(map: MapboxMap): string | null {
  // The private import list is cheap; getStyle() serializes the whole style.
  const fragments = (map as unknown as { style?: { fragments?: { id: string }[] } }).style?.fragments;
  let ids: string[];
  if (Array.isArray(fragments)) ids = fragments.map((f) => f.id);
  else {
    try { ids = (map.getStyle()?.imports ?? []).map((i) => i.id); } catch { return null; }
  }
  return pickStandardImport(ids, (id) => {
    try { return map.getFeaturesetDescriptors(id).some((d) => d.featuresetId === 'poi'); } catch { return false; }
  });
}
