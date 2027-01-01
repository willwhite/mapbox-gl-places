// The card's mini map: a small pitched Standard map with the place's building
// selected and its walking and driving access points.
// Everything comes from the Details response the card already has. One GL map
// is made on first use and moved into each card after that, so the page never
// holds more than one extra WebGL context.
import type { Map as MapboxMap, MapOptions } from 'mapbox-gl';
import type { Place } from '../types.ts';
import { h } from './dom.ts';

type LngLat = [number, number];

export interface MiniMapPoints {
  place: LngLat;
  walking: LngLat | null;
  driving: LngLat | null;
  /** The building's feature id in Standard's `buildings` featureset. */
  buildingId: number | string | null;
}

const isCoord = (lng: unknown, lat: unknown): boolean =>
  typeof lng === 'number' && typeof lat === 'number' && Number.isFinite(lng) && Number.isFinite(lat)
  && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;

/** What the mini map shows for a place, or null when it has no coordinates. Pure. */
export function miniMapPoints(place: Place): MiniMapPoints | null {
  const c = place.coordinates;
  if (!c || !isCoord(c.longitude, c.latitude)) return null;
  const routable = (name: string): LngLat | null => {
    const p = c.routable_points?.find((r) => r?.name === name);
    return p && isCoord(p.longitude, p.latitude) ? [p.longitude, p.latitude] : null;
  };
  // Details gives the id as a string; tile feature ids are numbers when they can be.
  const raw = place.building?.mapbox_standard_id;
  const buildingId = typeof raw === 'number' ? raw
    : typeof raw === 'string' && raw ? (/^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : raw)
    : null;
  return { place: [c.longitude, c.latitude], walking: routable('walking'), driving: routable('driving'), buildingId };
}

const SVG = {
  walking: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h8v13h1.5V16h-11v-1.5H4v-13Zm1.5 1.5v11.5h5V3h-5Zm3.3 5.2a.8.8 0 1 1 1.6 0 .8.8 0 0 1-1.6 0Z"/></svg>',
  driving: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 3h7.2l1.6 4H14a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-.5v1a1 1 0 0 1-2 0v-1h-7v1a1 1 0 0 1-2 0v-1H2a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.8l1.6-4Zm1 1.5L4.4 7h7.2l-1-2.5H5.4ZM4 8.7a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>',
};

const LABELS = { walking: 'Entrance', driving: 'Driving access' } as const;

function marker(kind: 'walking' | 'driving'): HTMLElement {
  const el = h('span', { class: `mbx-poi-mm-marker is-${kind}`, title: LABELS[kind] });
  el.innerHTML = SVG[kind]; // static SVG strings only
  return el;
}

function legendItem(kind: 'walking' | 'driving'): HTMLElement {
  const icon = h('span', { class: `mbx-poi-mm-key is-${kind}` });
  icon.innerHTML = SVG[kind];
  return h('li', null, icon, LABELS[kind]);
}

export interface MiniMapOptions {
  /** The Map constructor: the main map's own, so the plugin doesn't bundle GL JS. */
  MapCtor: new (options: MapOptions) => MapboxMap;
  token: () => string | null | undefined;
  /** The main map's lightPreset, so the mini map matches it. */
  preset: () => unknown;
  /** Clicking the mini map, or Enter or Space on it: the card's place. */
  onSelect: (place: LngLat) => void;
}

const IMPORT_ID = 'basemap';

export class MiniMap {
  private options: MiniMapOptions;
  private map: MapboxMap | null = null;
  private frame = 0;
  private buildingId: number | string | null = null;
  private points: MiniMapPoints | null = null;
  private wrap: HTMLElement;
  private canvas: HTMLElement;
  private markers: HTMLElement;
  private legend: HTMLElement;
  private placed: [HTMLElement, LngLat][] = [];

  constructor(options: MiniMapOptions) {
    this.options = options;
    this.canvas = h('div', { class: 'mbx-poi-mm-map' });
    this.markers = h('div', { class: 'mbx-poi-mm-markers' });
    this.legend = h('ul', { class: 'mbx-poi-mm-legend' });
    this.wrap = h('figure', { class: 'mbx-poi-minimap' },
      h('div', {
        class: 'mbx-poi-mm-frame', role: 'button', tabindex: 0, 'aria-label': 'Show this place on the map',
        onclick: (e: MouseEvent) => {
          // The mini map's own attribution and logo keep their clicks.
          if (!(e.target as Element).closest?.('.mapboxgl-ctrl')) this.select();
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          this.select();
        },
      }, this.canvas, this.markers),
      this.legend,
    );
    this.position = this.position.bind(this);
  }

  /**
   * The mini map for a place, to put in its card. Null when the place has no
   * coordinates. The map itself is set up on the next frame, once the element
   * is in the page and has a size.
   */
  show(place: Place): HTMLElement | null {
    const points = miniMapPoints(place);
    if (!points) return null;
    this.points = points;

    this.placed = [];
    if (points.walking) this.placed.push([marker('walking'), points.walking]);
    if (points.driving) this.placed.push([marker('driving'), points.driving]);
    this.markers.replaceChildren(...this.placed.map(([el]) => el));
    this.legend.replaceChildren(
      ...(points.walking ? [legendItem('walking')] : []),
      ...(points.driving ? [legendItem('driving')] : []),
    );
    this.legend.hidden = !points.walking && !points.driving;
    for (const [el] of this.placed) el.style.visibility = 'hidden'; // until the camera is set

    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update());
    return this.wrap;
  }

  private select(): void {
    if (this.points) this.options.onSelect(this.points.place);
  }

  /** Follows the main map's lightPreset. */
  setPreset(): void {
    const map = this.map;
    const preset = this.readPreset();
    if (!map || typeof preset !== 'string') return;
    try {
      if (map.getConfigProperty(IMPORT_ID, 'lightPreset') !== preset) map.setConfigProperty(IMPORT_ID, 'lightPreset', preset);
    } catch { /* style not loaded yet: it's set when the map is made */ }
  }

  remove(): void {
    cancelAnimationFrame(this.frame);
    this.map?.remove();
    this.map = null;
    this.wrap.remove();
  }

  private readPreset(): unknown {
    try { return this.options.preset(); } catch { return undefined; }
  }

  private update(): void {
    const points = this.points;
    if (!points || !this.wrap.isConnected || !this.canvas.clientWidth) return;
    if (!this.map) {
      const preset = this.readPreset();
      this.map = new this.options.MapCtor({
        container: this.canvas,
        accessToken: this.options.token() ?? undefined,
        style: {
          version: 8,
          imports: [{
            id: IMPORT_ID,
            url: 'mapbox://styles/mapbox/standard',
            config: {
              ...(typeof preset === 'string' ? { lightPreset: preset } : {}),
              // The card already names the place, and the building marks it.
              showPointOfInterestLabels: false,
              showTransitLabels: false,
            },
          }],
          sources: {},
          layers: [],
        },
        interactive: false,
        pitch: 55,
        bearing: -17,
        center: points.place,
        zoom: 16.5,
        fadeDuration: 0,
      } as MapOptions);
      this.map.on('render', this.position);
      this.map.on('style.load', () => this.selectBuilding(this.points?.buildingId ?? null));
    } else {
      this.map.resize();
      this.setPreset();
    }
    this.frameCamera(points);
    if (this.map.isStyleLoaded()) this.selectBuilding(points.buildingId);
    this.position();
  }

  /** Fits the place and its access points, pitched so buildings read as 3D. */
  private frameCamera(points: MiniMapPoints): void {
    const map = this.map!;
    const all = [points.place, points.walking, points.driving].filter((p): p is LngLat => !!p);
    const lngs = all.map((p) => p[0]);
    const lats = all.map((p) => p[1]);
    const bounds: [LngLat, LngLat] = [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
    const camera = map.cameraForBounds(bounds, { padding: 48, pitch: 55, bearing: -17, maxZoom: 16.5 });
    if (camera) map.jumpTo({ ...camera, pitch: 55, bearing: -17 });
    else map.jumpTo({ center: points.place, zoom: 16.5 });
  }

  /** Gives the building Standard's own `select` state, so no footprint request is needed. */
  private selectBuilding(id: number | string | null): void {
    const map = this.map;
    if (!map || id === this.buildingId) return;
    const target = (fid: number | string) => ({ id: fid, target: { featuresetId: 'buildings', importId: IMPORT_ID } }) as never;
    try {
      if (this.buildingId != null) map.setFeatureState(target(this.buildingId), { select: false });
      if (id != null) map.setFeatureState(target(id), { select: true });
      this.buildingId = id;
    } catch { /* an older Standard without the featureset: no highlight */ }
  }

  /** Keeps the HTML markers over their points. */
  private position(): void {
    const map = this.map;
    if (!map) return;
    for (const [el, at] of this.placed) {
      const p = map.project(at);
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      el.style.visibility = '';
    }
  }
}
