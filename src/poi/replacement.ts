// Hide and replace: highlights for POIs on official Standard, whose `poi`
// featureset only supports the `hide` state. The plugin hides Standard's POI
// and draws a highlighted copy in its place, from its own import (generated
// by scripts/build-replacement.ts). An import has its own sprite scope, which
// is what lets the copy use Standard's real icons.
import type { Map as MapboxMap } from 'mapbox-gl';
import fragment from '../style/replacement.json';
import { isPin, type PoiHit } from './source.ts';

export type CopyState = 'select' | 'viewed';

/** Highest wins when one POI is in several states. */
const PRIORITY: Record<CopyState, number> = { viewed: 0, select: 1 };
const SOURCE_ID = 'highlights';
const FEATURESET_ID = 'copies';
const INTERACTION_ID = 'mbx-places-copy-click';

type GeoJSONSourceLike = { setData(data: GeoJSON.FeatureCollection): unknown };
type FeatureRef = { id?: string | number; namespace?: string };

interface Entry { hit: PoiHit; state: CopyState }

/**
 * The properties Standard's `poi-label` reads, so the copy shows the same
 * name, icon and size as the label it replaces. The featureset exposes only
 * `name` (the local name), `class` and `maki`, while the label shows
 * `name_en` when there is one, prefers `maki_beta`, and sizes by `sizerank`.
 * Those come from the tile feature behind the featureset feature, which is
 * private, so fall back to the featureset's properties without it.
 */
function tileProperties(hit: PoiHit): Record<string, unknown> {
  const raw = (hit.feature as { _vectorTileFeature?: { properties?: Record<string, unknown> } })
    ._vectorTileFeature?.properties;
  if (raw && typeof raw.name === 'string') return { ...raw };
  return {
    name: hit.properties.name,
    class: hit.properties.class,
    maki: hit.properties.maki,
    // 16 is the usual sizerank for a POI.
    sizerank: 16,
  };
}

function keyOf(hit: PoiHit): string {
  const f = hit.feature as FeatureRef;
  return `${f.namespace ?? ''}:${f.id ?? hit.coordinates.join(',')}`;
}

export class Replacements {
  readonly importId: string;
  private map: MapboxMap | null = null;
  private basemapImportId: string;
  /** state -> POI key -> entry */
  private sets: Record<CopyState, Map<string, Entry>> = { select: new Map(), viewed: new Map() };
  /** POIs we've hidden, so we can show them again. */
  private hidden = new Map<string, PoiHit>();
  /** Pending hides, so the copy can fade in before the POI under it goes. */
  private hideTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /**
   * Copies of POIs that just lost their highlight. They stay, drawn plain,
   * until the POI under them has faded back in, so nothing dips.
   */
  private leaving = new Map<string, { hit: PoiHit; timer: ReturnType<typeof setTimeout> }>();
  /** The POI keys last written to the source. State changes alone don't rewrite it. */
  private writtenKeys: string | null = null;
  /** Copies waiting for our import's source to exist. */
  private pending: GeoJSON.FeatureCollection | null = null;
  /** While the fade is paused: the map's own value and how to stop waiting. */
  private fadeHold: { saved: number; stop: () => void } | null = null;

  constructor(options: { basemapImportId: string; importId?: string }) {
    this.basemapImportId = options.basemapImportId;
    this.importId = options.importId ?? 'mbx-places-highlight';
    this.onStyleLoad = this.onStyleLoad.bind(this);
    this.mirrorConfig = this.mirrorConfig.bind(this);
    this.onStyleData = this.onStyleData.bind(this);
  }

  /**
   * `onClick` hears clicks on copies. Copies aren't in Standard's `poi`
   * featureset, so without this a click on the selected POI would reach the
   * map as a blank click and close the card.
   */
  attach(map: MapboxMap, onClick?: (hit: PoiHit) => void): void {
    this.map = map;
    map.on('style.load', this.onStyleLoad);
    map.on('styledata', this.onStyleData);
    if (onClick) {
      map.addInteraction(INTERACTION_ID, {
        type: 'click',
        target: { featuresetId: FEATURESET_ID, importId: this.importId },
        handler: (e) => {
          const key = e.feature?.properties?.key;
          const hit = typeof key === 'string' ? this.find(key) : null;
          if (!hit) return false;
          onClick(hit);
          return true;
        },
      });
    }
    if (map.isStyleLoaded()) this.onStyleLoad();
  }

  detach(): void {
    const map = this.map;
    if (!map) return;
    this.clearAll();
    this.releaseFade();
    // The import is about to go, so leaving copies go with it.
    for (const { timer } of this.leaving.values()) clearTimeout(timer);
    this.leaving.clear();
    map.off('style.load', this.onStyleLoad);
    map.off('styledata', this.onStyleData);
    try { map.removeInteraction(INTERACTION_ID); } catch { /* never added */ }
    try { map.removeImport(this.importId); } catch { /* style already gone */ }
    this.map = null;
  }

  /** Replace every copy in `state` with these POIs. */
  set(state: CopyState, hits: PoiHit[]): void {
    const next = new Map(hits.map((hit) => [keyOf(hit), { hit, state }]));
    const prev = this.sets[state];
    if (prev.size === next.size && [...next.keys()].every((k) => prev.has(k))) return;
    this.sets[state] = next;
    this.sync();
  }

  private find(key: string): PoiHit | null {
    for (const set of Object.values(this.sets)) {
      const entry = set.get(key);
      if (entry) return entry.hit;
    }
    return null;
  }

  clearAll(): void {
    for (const s of Object.keys(this.sets) as CopyState[]) this.sets[s] = new Map();
    this.sync();
  }

  // ---------- internals ----------

  private onStyleLoad(): void {
    const map = this.map;
    if (!map) return;
    if (!this.hasImport()) {
      // Wait for Standard's import: ours goes after it, so copies sit on top
      // of its labels. onStyleData adds it then.
      if (!this.standardPresent()) return;
      // Above everything else, so copies sit on top of Standard's labels.
      // Start from the basemap's config: a write right after addImport can be
      // lost while the import loads.
      map.addImport({ id: this.importId, url: '', data: fragment as never, config: this.basemapConfig() } as never);
    }
    this.mirrorConfig();
    // A new style forgets feature-states, so hidden POIs are visible again.
    for (const t of this.hideTimers.values()) clearTimeout(t);
    this.hideTimers.clear();
    for (const { timer } of this.leaving.values()) clearTimeout(timer);
    this.leaving.clear();
    this.hidden.clear();
    this.writtenKeys = null;
    this.sync();
  }

  private onStyleData(): void {
    // setStyle diffs by default, and a diff can drop our import without a
    // style.load. Put it back once the new style has settled.
    if (!this.hasImport() && this.standardPresent()) {
      this.onStyleLoad();
      return;
    }
    this.mirrorConfig();
    this.flush();
  }

  /** Is Standard's import in the style yet? True when the private list isn't there to check. */
  private standardPresent(): boolean {
    const fragments = (this.map as unknown as { style?: { fragments?: { id: string }[] } } | null)?.style?.fragments;
    return Array.isArray(fragments) ? fragments.some((f) => f.id === this.basemapImportId) : true;
  }

  /**
   * `map.getStyle()` serializes every import and throws while one is still
   * loading, so read the import list from the private style when it's there.
   */
  private hasImport(): boolean {
    const map = this.map;
    if (!map) return false;
    const style = (map as unknown as { style?: { fragments?: { id: string }[] } }).style;
    if (Array.isArray(style?.fragments)) return style.fragments.some((f) => f.id === this.importId);
    try {
      return !!map.getStyle()?.imports?.some((i) => i.id === this.importId);
    } catch {
      // Still loading: an import is being added, most likely ours.
      return true;
    }
  }

  /** The basemap's values for the config keys the copy layer reads. */
  private basemapConfig(): Record<string, unknown> {
    const config: Record<string, unknown> = {};
    for (const key of Object.keys(fragment.schema)) {
      try {
        const value = this.map?.getConfigProperty(this.basemapImportId, key);
        if (value !== undefined && value !== null) config[key] = value;
      } catch { /* basemap not ready */ }
    }
    return config;
  }

  /**
   * Copies the basemap's config values the copy layer reads (lightPreset,
   * font, POI colours…) into our import, so copies match. Runs on styledata,
   * which fires when the developer changes config. It compares against our
   * import's own values rather than remembering what it wrote, because a
   * write while our import is still loading is lost.
   */
  private mirrorConfig(): void {
    const map = this.map;
    if (!map) return;
    for (const [key, value] of Object.entries(this.basemapConfig())) {
      let current: unknown;
      try { current = map.getConfigProperty(this.importId, key); } catch { return; /* import not ready */ }
      if (current === value) continue;
      try { map.setConfigProperty(this.importId, key, value as never); } catch { /* import not ready */ }
    }
  }

  private sync(): void {
    const map = this.map;
    if (!map) return;
    // One copy per POI, in its highest-priority state.
    const top = new Map<string, Entry>();
    for (const set of Object.values(this.sets)) {
      for (const [key, entry] of set) {
        const cur = top.get(key);
        if (!cur || PRIORITY[entry.state] > PRIORITY[cur.state]) top.set(key, entry);
      }
    }

    const gone = [...this.hidden.keys()].filter((k) => !top.has(k));
    const added = [...top.keys()].filter((k) => !this.hidden.has(k));
    // Pause GL's label fade around the swap (its private `_fadeDuration`), so
    // the copy and the POI under it change in the same frame. Not while the
    // camera moves: GL is fading other labels then, and they'd pop. Then, or
    // if GL lacks the field, the copy fades in over GL's usual fade.
    const instant = (gone.length > 0 || added.length > 0) && !map.isMoving() && this.holdFade();
    const fade = instant ? 0 : this.fadeDuration();

    // A POI that lost its highlight: show it again now. Standard re-places it
    // and fades it in, so keep its copy, drawn plain, until that's done.
    for (const [key, hit] of this.hidden) {
      if (top.has(key)) continue;
      clearTimeout(this.hideTimers.get(key));
      this.hideTimers.delete(key);
      this.setHide(hit, false);
      this.hidden.delete(key);
      if (fade === 0) continue;
      this.leaving.set(key, {
        hit,
        timer: setTimeout(() => {
          if (this.leaving.get(key)?.hit !== hit) return;
          this.leaving.delete(key);
          this.sync();
        }, fade),
      });
    }
    // A POI that got a highlight: hide it once its copy has faded in. If its
    // copy is still there from a moment ago, hide it at once.
    for (const [key, { hit }] of top) {
      if (this.hidden.has(key)) continue;
      const wasLeaving = this.leaving.get(key);
      if (wasLeaving) { clearTimeout(wasLeaving.timer); this.leaving.delete(key); }
      this.hidden.set(key, hit);
      if (wasLeaving || fade === 0) { this.setHide(hit, true); continue; }
      this.hideTimers.set(key, setTimeout(() => {
        this.hideTimers.delete(key);
        if (this.hidden.get(key) === hit) this.setHide(hit, true);
      }, fade));
    }

    // Every copy to draw: highlighted ones and plain leaving ones. 'plain'
    // isn't a highlight state, so the layer draws it like Standard does.
    const drawn = new Map<string, { hit: PoiHit; state: CopyState | 'plain' }>(top);
    for (const [key, { hit }] of this.leaving) drawn.set(key, { hit, state: 'plain' });

    // Rewriting the source reloads its tiles, and GL fades the new symbols
    // in, so write only when the set of copies changes. A change of state
    // (select to viewed, or to plain) is a feature-state change, which
    // repaints at once.
    const keys = [...drawn.keys()].sort().join('|');
    if (keys !== this.writtenKeys) {
      this.writtenKeys = keys;
      this.write({
        type: 'FeatureCollection',
        features: [...drawn.entries()].map(([key, { hit, state }]) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: hit.coordinates },
          properties: {
            ...tileProperties(hit),
            key,
            // The state when written; feature-state overrides it after that.
            state,
          },
        })),
      });
    }
    for (const [key, { state }] of drawn) {
      try {
        map.setFeatureState({ id: key, target: { featuresetId: FEATURESET_ID, importId: this.importId } } as never, { state });
      } catch { /* import still loading: the written property carries the state */ }
    }
  }

  /**
   * Sets GL's fade to 0 until the swap has been drawn: our source has loaded
   * its new tiles and GL has placed labels a few times since. Returns false
   * when the private field isn't there, so the caller fades as usual.
   */
  private holdFade(): boolean {
    const map = this.map as unknown as (MapboxMap & { _fadeDuration?: number }) | null;
    if (!map || typeof map._fadeDuration !== 'number') return false;
    const saved = this.fadeHold?.saved ?? map._fadeDuration;
    this.fadeHold?.stop();
    map._fadeDuration = 0;

    let tilesLoaded = false;
    let frames = 0;
    const onSourceData = (e: { sourceId?: string; tile?: unknown }) => {
      if (e.tile && String(e.sourceId).includes(SOURCE_ID)) { tilesLoaded = true; frames = 0; }
    };
    // A rewrite reloads our tiles; a state-only change doesn't, so don't wait
    // for tiles that won't come once a few frames have gone by.
    const onRender = () => {
      frames++;
      if ((tilesLoaded && frames >= 3) || frames >= 12) this.releaseFade();
      // An idle map draws only when asked, and GL places labels as it draws.
      else map.triggerRepaint();
    };
    const timeout = setTimeout(() => this.releaseFade(), 1000);
    // The camera started moving: other labels are about to fade, so give
    // them their fade back now.
    const onMoveStart = () => this.releaseFade();
    map.on('sourcedata', onSourceData);
    map.on('render', onRender);
    map.on('movestart', onMoveStart);
    this.fadeHold = {
      saved,
      stop: () => {
        map.off('sourcedata', onSourceData);
        map.off('render', onRender);
        map.off('movestart', onMoveStart);
        clearTimeout(timeout);
      },
    };
    map.triggerRepaint();
    return true;
  }

  private releaseFade(): void {
    const hold = this.fadeHold;
    if (!hold) return;
    hold.stop();
    this.fadeHold = null;
    const map = this.map as unknown as { _fadeDuration?: number } | null;
    if (map) map._fadeDuration = hold.saved;
  }

  private fadeDuration(): number {
    if (this.fadeHold) return this.fadeHold.saved;
    const ms = (this.map as unknown as { _fadeDuration?: number } | null)?._fadeDuration;
    return typeof ms === 'number' ? ms : 300;
  }

  private setHide(hit: PoiHit, hide: boolean): void {
    if (isPin(hit)) return; // nothing drawn under it
    try {
      this.map?.setFeatureState(hit.feature as Parameters<MapboxMap['setFeatureState']>[0], { hide });
    } catch { /* feature's tile is gone: nothing to show again */ }
  }

  private privateSource(): GeoJSONSourceLike | null {
    const style = (this.map as unknown as { style?: { getSource?: (id: string, scope: string) => unknown } })?.style;
    try {
      const src = style?.getSource?.(SOURCE_ID, this.importId) as GeoJSONSourceLike | undefined;
      return src && typeof src.setData === 'function' ? src : null;
    } catch {
      return null;
    }
  }

  private write(data: GeoJSON.FeatureCollection): void {
    this.pending = data;
    this.flush();
  }

  /** Writes pending copies once our import's source exists. Runs on styledata too. */
  private flush(): void {
    const map = this.map;
    const data = this.pending;
    if (!map || !data) return;
    const src = this.privateSource();
    if (src) { src.setData(data); this.pending = null; return; }
    // The private API is there but our import hasn't loaded yet: wait for styledata.
    const style = (map as unknown as { style?: { getSource?: unknown } }).style;
    if (typeof style?.getSource === 'function') return;
    // Public fallback: reload the import with the new data. Slow, but correct.
    if (!map.isStyleLoaded() || !this.hasImport()) return;
    const next = structuredClone(fragment) as unknown as { sources: Record<string, { data: unknown }> };
    next.sources[SOURCE_ID].data = data;
    try {
      map.updateImport(this.importId, { id: this.importId, url: '', data: next as never });
      this.pending = null;
    } catch { /* not ready */ }
  }
}
