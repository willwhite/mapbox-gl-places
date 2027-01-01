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
const PRESETS = ['dawn', 'day', 'dusk', 'night'] as const;

export async function startDemo(basemap: ImportSpecification): Promise<void> {
  mapboxgl.accessToken = demoToken();
  const slot = aboutPanel();
  const map = new mapboxgl.Map({
    container: 'map',
    style: { version: 8, imports: [basemap], sources: {}, layers: [] },
    center: HELSINKI,
    zoom: 16,
    hash: 'map', // named, so the card's permalink can share the fragment
  });
  map.on('load', () => {
    const places = new MapboxPlaces({ accessToken: mapboxgl.accessToken, permalink: true, miniMap: true });
    map.addControl(places);
    slot.append(controls(map));
    Object.assign(window, { places, map }); // handy for poking at in the console
  });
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
