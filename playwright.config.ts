// Browser smoke test: the demo on official Standard, against the live APIs.
// Needs a public token in VITE_MAPBOX_TOKEN (.env locally, a secret in CI).
import { defineConfig } from '@playwright/test';

const PORT = 5175;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1200, height: 800 },
    // Headless Chrome has no GPU: software WebGL for GL JS.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    // --bypass-lock: run beside a dev server already open for this project.
    command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
