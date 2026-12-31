import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (name: string) => fileURLToPath(new URL(`demo/${name}`, import.meta.url));

export default defineConfig({
  root: 'demo',
  envDir: '..',
  // Relative URLs, so the built demo works from any folder, such as GitHub Pages.
  base: './',
  // dist/ is the demo's public folder, so demo/umd.html can load the built bundle.
  publicDir: '../dist',
  server: { port: 5173, fs: { allow: ['..'] } },
  // `npm run build:demo`: the static demo site in site/.
  build: {
    outDir: '../site',
    emptyOutDir: true,
    target: 'es2022', // demo/main.ts uses top-level await
    chunkSizeWarningLimit: 2500, // GL JS alone is about 2 MB
    rollupOptions: { input: { index: page('index.html'), umd: page('umd.html') } },
  },
  test: {
    root: '.',
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
