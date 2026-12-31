// Shared demo setup: token check, the map, the plugin, and the controls.
import mapboxgl, { type ImportSpecification } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import MapboxPlaces, { type MapboxPlacesEvents } from '../src/index.ts';
import { aboutPanel } from './about.ts';

const token = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

export function fail(message: string): never {
  document.getElementById('map')!.replaceWith(Object.assign(document.createElement('p'), { className: 'demo-error', textContent: message }));
  throw new Error(message);
}

/** The public token from .env, refusing secret tokens. */
export function demoToken(): string {
  if (!token || token.startsWith('pk.your')) fail('No Mapbox token. Copy .env.example to .env and set VITE_MAPBOX_TOKEN to a public pk. token.');
  if (!token.startsWith('pk.')) fail('VITE_MAPBOX_TOKEN must be a public pk. token. Secret tokens must never reach the browser.');
  return token;
}

const LOCATIONS: [string, [number, number]][] = [
  ['Helsinki', [24.93864, 60.16839]],
  ['Brussels', [4.3525, 50.8467]],
  ['Paris', [2.3376, 48.8606]],
  ['London', [-0.1365, 51.5136]],
  ['New York', [-73.9897, 40.7411]],
];
const PRESETS = ['dawn', 'day', 'dusk', 'night'] as const;
const PAGES: [string, string][] = [['Official Standard', './'], ['UMD build', './umd.html']];
const VIA: Record<MapboxPlacesEvents['open']['via'], string> = {
  tile: 'mapbox_id from the tile',
  search: 'found with Search Box',
  none: 'no details found',
  id: 'opened by id',
};

export async function startDemo(page: string, basemap: ImportSpecification): Promise<void> {
  mapboxgl.accessToken = demoToken();
  const slot = aboutPanel();
  const map = new mapboxgl.Map({
    container: 'map',
    style: { version: 8, imports: [basemap], sources: {}, layers: [] },
    center: LOCATIONS[0][1],
    zoom: 16,
    hash: true,
  });
  map.on('load', () => {
    // ?fade=1 turns instant highlights off, to compare with GL's usual fade.
    const instantHighlights = new URLSearchParams(location.search).get('fade') !== '1';
    const places = new MapboxPlaces({ accessToken: mapboxgl.accessToken, instantHighlights });
    map.addControl(places);
    slot.append(controls(map, places, page));
    Object.assign(window, { places, map }); // handy for poking at in the console
  });
}

function controls(map: mapboxgl.Map, places: MapboxPlaces, page: string): HTMLElement {
  const panel = document.createElement('nav');
  panel.className = 'demo-panel';
  panel.setAttribute('aria-label', 'Demo controls');

  // A labelled row of buttons. Returns the row; the buttons go in its group.
  const group = (label: string, children: HTMLElement[]) => {
    const g = document.createElement('div');
    g.className = 'demo-group';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    g.append(...children);
    const name = document.createElement('span');
    name.className = 'demo-label';
    name.textContent = label;
    name.setAttribute('aria-hidden', 'true');
    const row = document.createElement('div');
    row.className = 'demo-row';
    row.append(name, g);
    return row;
  };
  const button = (text: string, onclick: () => void, pressed?: boolean) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = onclick;
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    return b;
  };
  const link = (text: string, href: string, current: boolean) => {
    const a = document.createElement('a');
    a.textContent = text;
    a.href = href + location.search + location.hash;
    if (current) a.setAttribute('aria-current', 'page');
    return a;
  };
  const pressOnly = (row: HTMLElement, on: HTMLElement) =>
    row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === on)));

  const pages = group('Style', PAGES.map(([name, href]) => link(name, href, name === page)));
  const locations = group('Location', LOCATIONS.map(([name, center]) =>
    button(name, () => map.flyTo({ center, zoom: 16, essential: true }))));

  const current = map.getConfigProperty('basemap', 'lightPreset') as string;
  const presets = group('Light preset', []);
  for (const preset of PRESETS) {
    const b = button(preset[0].toUpperCase() + preset.slice(1), () => {
      map.setConfigProperty('basemap', 'lightPreset', preset);
      pressOnly(presets, b);
    }, preset === current);
    presets.querySelector('.demo-group')!.append(b);
  }

  // Demo only: how the last card found its place.
  const via = document.createElement('span');
  via.className = 'demo-via';
  via.setAttribute('role', 'status');
  via.textContent = 'Click a place';
  places.on('open', (e) => { via.textContent = `${e.tile.name ?? e.place?.name ?? 'Place'}: ${VIA[e.via]}`; });
  places.on('error', (e) => { via.textContent = `Error: ${e.api ?? ''} ${e.status ?? e.error.message}`; });

  // Experimental: pause GL's label fade while highlights swap (official Standard only).
  const fadeOn = new URLSearchParams(location.search).get('fade') === '1';
  const fadeLink = (text: string, fade: boolean) => {
    const a = link(text, '', fade === fadeOn);
    const params = new URLSearchParams(location.search);
    if (fade) params.set('fade', '1'); else params.delete('fade');
    const q = params.toString();
    a.href = location.pathname + (q ? `?${q}` : '') + location.hash;
    return a;
  };
  const highlight = group('Highlight', [fadeLink('Instant', false), fadeLink('Fade', true)]);

  panel.append(pages, locations, presets, highlight, group('Last card', [via]));
  return panel;
}
