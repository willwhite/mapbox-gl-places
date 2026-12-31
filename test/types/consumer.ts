// Compiled against dist/types by `npm run test:types`, the way a TypeScript
// app would see the package. Not run.
import mapboxgl from 'mapbox-gl';
import MapboxPlaces, { ApiError, type MapboxPlacesOptions, type Place } from 'mapbox-gl-places';

const options: MapboxPlacesOptions = { search: { language: 'fi' }, theme: 'map', card: { maxAttributes: 3 } };
const map = new mapboxgl.Map({ container: 'map', style: 'mapbox://styles/mapbox/standard' });
const places = new MapboxPlaces(options);
map.addControl(places);

places.on('open', (e) => {
  const place: Place | null = e.place;
  const via: 'tile' | 'search' | 'none' | 'id' = e.via;
  console.log(place?.name, via, e.mapboxId);
});
places.on('request', (e) => console.log(e.api, e.units));
places.on('error', (e) => { if (e.error instanceof ApiError) console.log(e.error.status); });
void places.open('dXJuOm1ieHBvaTo0');
places.close();
places.remove();
