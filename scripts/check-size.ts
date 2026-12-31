// Fails if a built file grows past its gzipped budget. Run after `npm run build`.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGETS: [file: string, kb: number][] = [
  ['dist/index.js', 20],
  ['dist/mapbox-places.umd.js', 18],
  ['dist/style.css', 3],
];

let failed = false;
for (const [file, kb] of BUDGETS) {
  const size = gzipSync(readFileSync(file)).length / 1024;
  const ok = size <= kb;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: ${size.toFixed(1)} KB gzipped (budget ${kb} KB)`);
}
if (failed) process.exit(1);
