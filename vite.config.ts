import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'demo',
  envDir: '..',
  // dist/ is the demo's public folder, so demo/umd.html can load the built bundle.
  publicDir: '../dist',
  server: { port: 5173, fs: { allow: ['..'] } },
  test: {
    root: '.',
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
