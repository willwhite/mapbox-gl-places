// Official Standard by URL. POIs have no mapbox_id yet, so cards come through
// Search Box and highlights use hide and replace.
import { startDemo } from './shared.ts';

await startDemo('Official Standard', { id: 'basemap', url: 'mapbox://styles/mapbox/standard' });
