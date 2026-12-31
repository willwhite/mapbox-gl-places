// Library build: ESM and UMD bundles of src/index.ts. `npm run build` also
// emits type declarations (tsconfig.build.json) and copies the card CSS.
import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: 'src/index.ts',
      name: 'MapboxPlaces',
      formats: ['es', 'umd'],
      fileName: (format) => (format === 'es' ? 'index.js' : 'mapbox-places.umd.js'),
    },
    rollupOptions: {
      // Types only today, but never bundle GL JS if a runtime import appears.
      external: ['mapbox-gl'],
      output: { globals: { 'mapbox-gl': 'mapboxgl' }, exports: 'named' },
    },
  },
});
