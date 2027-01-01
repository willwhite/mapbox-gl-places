/**
 * MapboxPlaces: click a POI on Mapbox Standard and get a place card from the
 * Places API.
 *
 *   const places = new MapboxPlaces();
 *   map.addControl(places);
 *   places.on('open', (e) => console.log(e.place?.name, e.via));
 *
 * Works on official Standard out of the box. When a POI carries `mapbox_id`
 * (a style that exposes it, or Standard once it ships), the card comes straight
 * from Places Details. When it doesn't, the plugin finds the place with Search
 * Box first. Highlights use feature-states when the style exposes ids, and hide
 * and replace on official Standard. See README.
 *
 * Every card open makes billable requests with your access token: see README.
 */
import type { IControl, Map as MapboxMap } from 'mapbox-gl';
import { ApiError, type ApiName } from './api/errors.ts';
import { PlacesClient } from './api/places-client.ts';
import { SearchClient } from './api/search-client.ts';
import { errorBody, loadingBody, noMatchBody, placeBody, type CardContext, type CardTarget } from './card/bodies.ts';
import { h, ICONS } from './card/dom.ts';
import { MiniMap } from './card/mini-map.ts';
import { injectStyles } from './card/styles.ts';
import { Evented } from './evented.ts';
import { findDrawnPoi, isPlacesId } from './logic/match.ts';
import { resolveTheme, type ThemeOption } from './logic/theme.ts';
import { Replacements } from './poi/replacement.ts';
import { PlaceResolver, type Via } from './poi/resolve.ts';
import { isPin, pinHit, type PoiHit } from './poi/source.ts';
import { findStandardImport, StandardSource } from './poi/standard-source.ts';
import type { Place, PoiProperties } from './types.ts';

export interface MapboxPlacesOptions {
  /** Defaults to the token passed to the Map, then the mapboxgl global (UMD). */
  accessToken?: string | null;
  /**
   * The id Standard is imported under. By default the plugin finds it: the
   * import with a `poi` featureset, preferring 'basemap', which is the id GL
   * gives Standard when it's the map's style URL.
   */
  importId?: string;
  /**
   * Find POIs that have no mapbox_id with Search Box. Default true. Pass
   * `{ language }` to fix the search language instead of guessing it from the
   * country of the results.
   */
  search?: boolean | { language?: string };
  /** Card colours. 'map' (default) follows Standard's lightPreset: dusk and night are dark. */
  theme?: ThemeOption;
  card?: {
    /** Map width below which the card becomes a bottom sheet. Default 640. */
    compactBreakpoint?: number;
    /** [attributeKey, label] pairs shown as chips when true. */
    attributes?: [string, string][];
    maxAttributes?: number;
    /** Replace the card body. Return null to keep the default. */
    render?: (place: Place, tile: PoiProperties) => HTMLElement | null;
  };
  /** Inject the card CSS. Default true; set false and load dist/style.css yourself. */
  injectCss?: boolean;
  /**
   * Keep the open card in the URL fragment, so a copied link opens it again.
   * True adds `place=<Places id>`; a string names the parameter instead.
   * Default false. Throws if the map's `hash` is `true`, which replaces the
   * whole fragment: give the map's hash a name, such as `hash: 'map'`.
   */
  permalink?: boolean | string;
  /**
   * Show a small pitched map in the card, with the place's building selected,
   * a pin on the place, and its walking and driving access points. Default
   * false. It's one extra GL map, reused for every card, whose tiles count as
   * map loads on the token. It's left out of the bottom sheet on small maps.
   */
  miniMap?: boolean;
}

export type OpenVia = Via | 'id';

export interface MapboxPlacesEvents {
  [key: string]: unknown;
  /** A card finished loading. `place` is null when no details were found. */
  open: { place: Place | null; tile: PoiProperties; mapboxId: string | null; via: OpenVia };
  close: Record<string, never>;
  hover: { tile: PoiProperties | null; mapboxId: string | null };
  /** Fired before every billable request. */
  request: { api: ApiName; units: number };
  error: { api?: ApiName; status?: number; error: Error };
}

const DEFAULT_ATTRIBUTES: [string, string][] = [
  ['reservations_required', 'Reservations required'],
  ['feature_outdoor_seating', 'Outdoor seating'],
  ['service_takeout', 'Takeout'],
  ['service_delivery', 'Delivery'],
  ['feature_drive_through', 'Drive-through'],
  ['accommodation_wheelchair_accessible_entrance', 'Wheelchair-accessible entrance'],
  ['feature_wi_fi', 'Wi-Fi'],
];

/** Feature-state keys a style that exposes ids is expected to draw. */
const STATE_KEYS = { hover: 'highlight', select: 'select' } as const;
type Kind = keyof typeof STATE_KEYS;

let instances = 0;

/** Zoom a permalink opens at, centred on its place. */
const LINK_ZOOM = 17;

const keyOf = (hit: PoiHit) => hit.mapboxId ?? `${hit.properties.name}@${hit.coordinates.join(',')}`;

export class MapboxPlaces extends Evented<MapboxPlacesEvents> implements IControl {
  private options: {
    accessToken: string | null;
    importId: string | null;
    search: { language?: string } | null;
    theme: ThemeOption;
    compactBreakpoint: number;
    attributes: [string, string][];
    maxAttributes: number;
    render: ((place: Place, tile: PoiProperties) => HTMLElement | null) | null;
    injectCss: boolean;
    permalink: string | null;
    miniMap: boolean;
  };
  private map: MapboxMap | null = null;
  private source: StandardSource | null = null;
  private replacements: Replacements | null = null;
  /** The import that holds Standard: the option, or found when the style loads. */
  private importId: string;
  private warnedNoStandard = false;
  private idleCheck = false;
  private resolver: PlaceResolver;
  private ctx: CardContext;
  private control!: HTMLElement;
  private el!: HTMLElement;
  private body!: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private miniMap: MiniMap | null = null;
  private hovered: PoiHit | null = null;
  private selected: PoiHit | null = null;
  /** The card's current place: mapbox_id, or name@coordinates without one. */
  private current: string | null = null;

  constructor(options: MapboxPlacesOptions = {}) {
    super();
    const search = options.search ?? true;
    this.options = {
      accessToken: options.accessToken ?? null,
      importId: options.importId ?? null,
      search: search === false ? null : search === true ? {} : search,
      theme: options.theme ?? 'map',
      compactBreakpoint: options.card?.compactBreakpoint ?? 640,
      attributes: options.card?.attributes ?? DEFAULT_ATTRIBUTES,
      maxAttributes: options.card?.maxAttributes ?? 4,
      render: options.card?.render ?? null,
      injectCss: options.injectCss ?? true,
      permalink: options.permalink === true ? 'place' : options.permalink || null,
      miniMap: options.miniMap ?? false,
    };
    const token = () => this.token();
    const request = (api: ApiName) => this.fire('request', { api, units: 1 });
    const places = new PlacesClient({ token, onRequest: () => request('places') });
    const searchClient = this.options.search ? new SearchClient({ token, onRequest: () => request('search') }) : null;
    this.resolver = new PlaceResolver({ places, search: searchClient, language: this.options.search?.language });
    this.importId = this.options.importId ?? 'basemap';
    this.ctx = {
      headingId: `mbx-places-name-${++instances}`,
      attributes: this.options.attributes,
      maxAttributes: this.options.maxAttributes,
      token,
      // Not in the bottom sheet: there's no room for it beside the details.
      miniMap: this.options.miniMap
        ? (place) => (this.el.classList.contains('is-compact') ? null : this.miniMap?.show(place) ?? null)
        : null,
    };
    this.onKey = this.onKey.bind(this);
    this.applyTheme = this.applyTheme.bind(this);
    this.onStyleData = this.onStyleData.bind(this);
    if (this.options.permalink) {
      this.on('open', (e) => this.writeUrl(e.place ? e.mapboxId : null));
      this.on('close', () => this.writeUrl(null));
    }
  }

  // ---------- IControl ----------

  onAdd(map: MapboxMap): HTMLElement {
    this.checkHash(map);
    this.map = map;
    if (this.options.injectCss) injectStyles();
    if (!this.token()) {
      // Bundled apps set `mapboxgl.accessToken` on GL JS's module, which the
      // plugin can't see. Every request would fail with a 401.
      console.warn('MapboxPlaces: no access token found. Pass `accessToken` to MapboxPlaces or to the Map.');
    }

    const container = map.getContainer();
    this.body = h('div', { class: 'mbx-poi-body' });
    const closeBtn = h('button', { type: 'button', class: 'mbx-poi-close', 'aria-label': 'Close place details', onclick: () => this.close() });
    closeBtn.innerHTML = ICONS.close;
    this.el = h('section', { class: 'mbx-poi-card', role: 'dialog', 'aria-labelledby': this.ctx.headingId, hidden: true }, closeBtn, this.body);
    container.appendChild(this.el);
    if (this.options.miniMap) {
      this.miniMap = new MiniMap({
        // The main map's own constructor, so the plugin doesn't bundle GL JS.
        MapCtor: map.constructor as ConstructorParameters<typeof MiniMap>[0]['MapCtor'],
        token: () => this.token(),
        preset: () => map.getConfigProperty(this.importId, 'lightPreset'),
        onSelect: (place) => this.centre(place),
      });
    }

    if (!this.options.importId) {
      if (map.isStyleLoaded()) this.importId = this.findImport() ?? this.importId;
      map.on('styledata', this.onStyleData);
    }
    this.bind(this.importId);

    document.addEventListener('keydown', this.onKey);
    map.on('styledata', this.applyTheme); // fires when lightPreset changes
    this.applyTheme();

    this.resizeObserver = new ResizeObserver(() => {
      this.el.classList.toggle('is-compact', container.clientWidth < this.options.compactBreakpoint);
    });
    this.resizeObserver.observe(container);

    // The control itself has no UI yet; the panel (categories, recent) comes in Phases 3 and 5.
    this.control = h('div', { class: 'mapboxgl-ctrl mbx-places-ctrl', hidden: true });

    const linked = this.readUrl();
    if (linked) void this.openById(linked, true);
    return this.control;
  }

  onRemove(): void {
    const map = this.map;
    if (!map) return;
    this.close();
    this.mark('hover', null);
    this.unbind();
    map.off('styledata', this.onStyleData);
    map.off('styledata', this.applyTheme);
    document.removeEventListener('keydown', this.onKey);
    this.resizeObserver?.disconnect();
    this.miniMap?.remove();
    this.miniMap = null;
    this.el.remove();
    this.control.remove();
    this.map = null;
  }

  // ---------- finding Standard ----------

  /** Listens to Standard's POIs in this import, and draws highlights for them. */
  private bind(importId: string): void {
    const map = this.map;
    if (!map) return;
    this.unbind();
    this.importId = importId;
    this.source = new StandardSource({ featuresetId: 'poi', importId });
    this.source.attach(map, {
      enter: (hit) => { this.mark('hover', hit); this.fire('hover', { tile: hit.properties, mapboxId: hit.mapboxId }); },
      leave: () => { this.mark('hover', null); this.fire('hover', { tile: null, mapboxId: null }); },
      click: (hit) => void this.openHit(hit),
      blankClick: () => this.close(),
    });
    this.replacements = new Replacements({ basemapImportId: importId });
    this.replacements.attach(map, (hit) => void this.openHit(hit));
  }

  private unbind(): void {
    if (!this.source) return;
    this.close();
    this.mark('hover', null);
    this.replacements?.detach();
    this.source.detach();
    this.source = null;
    this.replacements = null;
  }

  private findImport(): string | null {
    const id = this.map ? findStandardImport(this.map) : null;
    if (!id && !this.warnedNoStandard) {
      this.warnedNoStandard = true;
      console.warn("MapboxPlaces: no Mapbox Standard import with a 'poi' featureset on this map, so POIs won't open cards. Pass `importId` if Standard is there under another id.");
    }
    return id;
  }

  /**
   * A new style may import Standard under another id. Checked on every
   * styledata, because setStyle's diff swaps imports without a style.load.
   */
  private onStyleData(): void {
    const map = this.map;
    if (!map) return;
    // An import's featuresets are known once it has loaded, before the
    // whole style reports loaded, so don't wait for that.
    const id = findStandardImport(map);
    if (id && id !== this.importId) this.bind(id);
    else if (!id && !this.idleCheck) {
      // Mid-swap there's briefly no Standard; warn only if there still isn't
      // one once the map settles.
      this.idleCheck = true;
      map.once('idle', () => {
        this.idleCheck = false;
        if (this.map && !findStandardImport(this.map)) this.findImport();
      });
    }
  }

  // ---------- public API ----------

  /** Same as map.addControl(places). */
  addTo(map: MapboxMap): this {
    map.addControl(this);
    return this;
  }

  /** Removes the plugin from its map. */
  remove(): this {
    this.map?.removeControl(this);
    return this;
  }

  /**
   * Opens the card for a Places id, e.g. from a list, and highlights the
   * place on the map once the camera settles: the POI if the map draws it,
   * otherwise a pin.
   */
  async open(mapboxId: string): Promise<void> {
    return this.openById(mapboxId, false);
  }

  /** `fromLink`: the place sets the view, over the map's own hash. */
  private async openById(mapboxId: string, fromLink: boolean): Promise<void> {
    if (!this.map || !mapboxId || mapboxId === this.current) return;
    this.mark('select', null);
    this.current = mapboxId;
    this.show(loadingBody(this.ctx, {}));
    try {
      const place = await this.resolver.resolve({ mapboxId, properties: {}, coordinates: [0, 0], feature: null });
      if (this.current !== mapboxId || !place.place) return;
      const c = place.place.coordinates;
      const coordinates: [number, number] | null = c ? [c.longitude, c.latitude] : null;
      this.render(this.options.render?.(place.place, {}) || placeBody(this.ctx, place.place, {}, { mapboxId, coordinates }));
      if (coordinates) {
        if (fromLink) this.map?.easeTo({ center: coordinates, zoom: LINK_ZOOM, offset: this.cardOffset(), duration: 0 });
        else this.reveal(coordinates);
        this.highlightPlace(mapboxId, place.place.name ?? '', coordinates, fromLink, place.place.primary_category);
      }
      this.fire('open', { place: place.place, tile: {}, mapboxId, via: 'id' });
    } catch (err) {
      if (this.current === mapboxId) this.render(errorBody(this.ctx, {}, err, { mapboxId, coordinates: null }));
      this.reportError(err);
    }
  }

  close(): void {
    if (!this.current) return;
    this.mark('select', null);
    this.current = null;
    this.el.hidden = true;
    this.fire('close', {});
  }

  /**
   * Selects the drawn POI for a card opened by id, once the map is idle.
   * Skipped if the user has moved on, or if no drawn POI matches. For a
   * link, also centres on the POI: Places' coordinates can be 10–20 m from
   * where the map draws it. If no drawn POI matches, as where nearby labels
   * hide it or Places puts it far from the map's icon, the plugin draws its
   * own pin at the place instead, so the map always shows where it is.
   */
  private highlightPlace(mapboxId: string, name: string, coordinates: [number, number], centre: boolean, category?: string): void {
    const map = this.map;
    if (!map) return;
    map.once('idle', () => {
      if (this.map !== map || this.current !== mapboxId || !this.source) return;
      const drawn = this.source.rendered().map((hit) => ({
        hit, mapboxId: hit.mapboxId, name: hit.properties.name ?? '', coordinates: hit.coordinates,
      }));
      const found = findDrawnPoi({ mapboxId, name, coordinates }, drawn);
      if (!found) {
        this.mark('select', pinHit(mapboxId, name, coordinates, category));
        return;
      }
      this.mark('select', found.hit);
      // A snap, like the first move: the link's view is still being set up.
      if (centre) map.easeTo({ center: found.hit.coordinates, offset: this.cardOffset(), duration: 0 });
      // So clicking the highlighted POI doesn't open the same card again.
      this.current = keyOf(found.hit);
    });
    map.triggerRepaint(); // an idle map fires idle again after one frame
  }

  // ---------- permalink ----------

  /**
   * The card's id shares the URL fragment with the map's hash, which only
   * works when that hash is named (`#map=17/60.17/24.94&place=…`). An unnamed
   * hash rewrites the whole fragment whenever the map moves, and can't read
   * its position with another parameter there. GL keeps the hash as the
   * private `map._hash`; if that's gone, there's nothing to check.
   */
  private checkHash(map: MapboxMap): void {
    const name = this.options.permalink;
    if (!name) return;
    const hash = (map as unknown as { _hash?: { _hashName?: string } })._hash;
    if (!hash) return;
    if (!hash._hashName) {
      throw new Error("MapboxPlaces: permalink can't share the URL fragment with the map's `hash: true`. Name the map's hash instead, such as `hash: 'map'`.");
    }
    if (hash._hashName === encodeURIComponent(name)) {
      throw new Error(`MapboxPlaces: permalink and the map's hash both use '${name}'. Give one of them another name.`);
    }
  }

  /** The fragment as key=value parts, the format GL's named hash writes. */
  private static fragment(): [string, string][] {
    return location.hash.slice(1).split('&').filter(Boolean).map((part) => {
      const i = part.indexOf('=');
      return i < 0 ? [part, ''] : [part.slice(0, i), part.slice(i + 1)];
    });
  }

  /** The Places id in the URL fragment, if permalink is on and it looks like one. */
  private readUrl(): string | null {
    const name = this.options.permalink;
    if (!name) return null;
    const part = MapboxPlaces.fragment().find(([key]) => key === encodeURIComponent(name));
    if (!part) return null;
    const id = decodeURIComponent(part[1]);
    return isPlacesId(id) ? id : null;
  }

  /**
   * Writes or removes the card's id in the fragment, keeping its other parts
   * (the map's hash), without adding a history entry.
   */
  private writeUrl(mapboxId: string | null): void {
    const name = this.options.permalink;
    if (!name) return;
    const key = encodeURIComponent(name);
    const parts = MapboxPlaces.fragment().filter(([k]) => k !== key);
    if (mapboxId) parts.push([key, encodeURIComponent(mapboxId)]);
    const fragment = parts.map(([k, v]) => (v ? `${k}=${v}` : k)).join('&');
    const href = location.href.replace(/#.*$/, '') + (fragment ? `#${fragment}` : '');
    if (href !== location.href) history.replaceState(history.state, '', href);
  }

  // ---------- opening a card from the map ----------

  private async openHit(hit: PoiHit): Promise<void> {
    const key = keyOf(hit);
    if (key === this.current) return; // already open: no requests
    this.mark('select', hit);
    this.current = key;

    // Show what the tile already knows straight away, then fill in details.
    this.show(loadingBody(this.ctx, hit.properties));
    this.reveal(hit.coordinates);

    try {
      const r = await this.resolver.resolve(hit);
      if (this.current !== key) return; // user moved on
      const target: CardTarget = { mapboxId: r.mapboxId, coordinates: hit.coordinates };
      if (!r.place) {
        this.render(noMatchBody(this.ctx, hit.properties, target));
      } else {
        this.render(this.options.render?.(r.place, hit.properties) || placeBody(this.ctx, r.place, hit.properties, target));
      }
      this.reveal(hit.coordinates);
      this.fire('open', { place: r.place, tile: hit.properties, mapboxId: r.mapboxId, via: r.via });
    } catch (err) {
      if (this.current === key) {
        this.render(errorBody(this.ctx, hit.properties, err, { mapboxId: hit.mapboxId, coordinates: hit.coordinates }));
      }
      this.reportError(err);
    }
  }

  private reportError(err: unknown): void {
    const error = err instanceof Error ? err : new Error(String(err));
    this.fire('error', err instanceof ApiError ? { api: err.api, status: err.status, error } : { error });
  }

  // ---------- highlight ----------

  /**
   * Moves the hover or select highlight to `hit`, or clears it. Styles that
   * expose ids draw feature-states. Official Standard gets hide and replace,
   * for the selected POI only: swapping copies on every hover was too busy.
   */
  private mark(kind: Kind, hit: PoiHit | null): void {
    const prev = kind === 'hover' ? this.hovered : this.selected;
    if (prev === hit || (prev && hit && prev.feature === hit.feature)) return;
    if (kind === 'hover') this.hovered = hit; else this.selected = hit;
    if (!this.source || !this.replacements) return;

    if (prev && !isPin(prev)) this.source.setState(prev, STATE_KEYS[kind], false);
    if (hit && this.source.stylesExposeIds && !isPin(hit)) {
      this.source.setState(hit, STATE_KEYS[kind], true);
      if (kind === 'select') this.replacements.set('select', []);
      return;
    }
    if (kind === 'select') this.replacements.set('select', hit ? [hit] : []);
  }

  // ---------- card shell ----------

  private token(): string | null | undefined {
    // GL JS keeps the token it was given in its own module, which a plugin
    // can't import without bundling a second copy. So: the option, then the
    // token passed to the Map constructor, then the UMD global.
    const mapToken = (this.map as unknown as { _requestManager?: { _customAccessToken?: string | null } } | null)
      ?._requestManager?._customAccessToken;
    return this.options.accessToken || mapToken || (globalThis as { mapboxgl?: { accessToken?: string } }).mapboxgl?.accessToken;
  }

  private show(node: HTMLElement): void {
    this.render(node);
    this.el.hidden = false;
  }

  private render(node: HTMLElement): void {
    this.body.replaceChildren(node);
    this.el.scrollTop = 0;
  }

  private applyTheme(): void {
    const map = this.map;
    if (!map || !this.el) return;
    const theme = resolveTheme(this.options.theme, () => map.getConfigProperty(this.importId, 'lightPreset'));
    this.el.classList.toggle('is-dark', theme === 'dark');
    this.el.classList.toggle('is-light', theme === 'light');
    this.miniMap?.setPreset();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.current) this.close();
  }

  // Pan only if the card covers the POI, or it's off the map: a card opened
  // by id, such as from a link made on a wider screen.
  private reveal(coords: [number, number]): void {
    const map = this.map;
    if (!map) return;
    const box = map.getContainer().getBoundingClientRect();
    const card = this.el.getBoundingClientRect();
    const p = map.project(coords);
    const left = card.left - box.left;
    const top = card.top - box.top;
    const m = 24;
    const covered = p.x > left - m && p.x < left + card.width + m && p.y > top - m && p.y < top + card.height + m;
    const offMap = p.x < m || p.x > box.width - m || p.y < m || p.y > box.height - m;
    if (!covered && !offMap) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ center: coords, offset: this.cardOffset(), duration: reduce ? 0 : 500 });
  }

  /**
   * Centres the main map on the open card's place, beside the card. The
   * drawn POI's position when there is one: Places' coordinates can be
   * 10–20 m from where the map draws it.
   */
  private centre(place: [number, number]): void {
    const map = this.map;
    if (!map) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ center: this.selected?.coordinates ?? place, offset: this.cardOffset(), duration: reduce ? 0 : 500 });
  }

  /**
   * Where to centre a place so the open card doesn't cover it. Above a bottom
   * sheet, the middle of the space left. Beside the desktop card, the middle
   * of the map when the card in its corner leaves that clear, otherwise the
   * middle of the space beside the card.
   */
  private cardOffset(): [number, number] {
    const map = this.map;
    if (!map) return [0, 0];
    const card = this.el.getBoundingClientRect();
    if (this.el.classList.contains('is-compact')) return [0, -card.height / 2];
    const box = map.getContainer().getBoundingClientRect();
    // Room for the POI's icon and label around the centre.
    const mx = 80;
    const my = 40;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const clear = cx + mx < card.left || cx - mx > card.right || cy + my < card.top || cy - my > card.bottom;
    return clear ? [0, 0] : [card.width / 2 + 12, 0];
  }
}

export default MapboxPlaces;
