// Shared demo setup: token check, the map, the plugin, and the controls.
import mapboxgl, { type ImportSpecification } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import MapboxPlaces from '../src/index.ts';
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

const HELSINKI: [number, number] = [24.93864, 60.16839];
const NEAR_YOU_TIMEOUT = 1500;
const PRESETS = ['dawn', 'day', 'dusk', 'night'] as const;

export async function startDemo(basemap: ImportSpecification): Promise<void> {
  mapboxgl.accessToken = demoToken();
  const slot = aboutPanel();
  const map = new mapboxgl.Map({
    container: 'map',
    style: { version: 8, imports: [basemap], sources: {}, layers: [] },
    center: (await nearYou(mapboxgl.accessToken)) ?? HELSINKI,
    zoom: 16,
    hash: 'map', // named, so the card's permalink can share the fragment
  });
  map.on('load', () => {
    const places = new MapboxPlaces({ accessToken: mapboxgl.accessToken, permalink: true });
    map.addControl(places);
    slot.append(controls(map));
    Object.assign(window, { places, map }); // handy for poking at in the console
  });
}

/**
 * Somewhere with places near the visitor, so the demo opens on their own city.
 * Search Box locates them by their IP address (`proximity=ip`): the nearest
 * cafe stands in for where they are, and no other service sees the visitor.
 * Skipped when the link has its own view or place, and gives up quietly (the
 * demo opens in Helsinki) if the request fails or takes too long.
 */
async function nearYou(accessToken: string): Promise<[number, number] | null> {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.has('map') || hash.has('place')) return null;
  const url = new URL('https://api.mapbox.com/search/searchbox/v1/category/cafe');
  url.search = new URLSearchParams({ proximity: 'ip', limit: '1', access_token: accessToken }).toString();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(NEAR_YOU_TIMEOUT) });
    if (!res.ok) return null;
    const body = (await res.json()) as { features?: { geometry?: { coordinates?: [number, number] } }[] };
    return body.features?.[0]?.geometry?.coordinates ?? null;
  } catch {
    return null;
  }
}

function controls(map: mapboxgl.Map): HTMLElement {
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
  const pressOnly = (row: HTMLElement, on: HTMLElement) =>
    row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === on)));

  const current = map.getConfigProperty('basemap', 'lightPreset') as string;
  const presets = group('Light preset', []);
  for (const preset of PRESETS) {
    const b = button(preset[0].toUpperCase() + preset.slice(1), () => {
      map.setConfigProperty('basemap', 'lightPreset', preset);
      pressOnly(presets, b);
    }, preset === current);
    presets.querySelector('.demo-group')!.append(b);
  }

  panel.append(presets);
  return panel;
}
