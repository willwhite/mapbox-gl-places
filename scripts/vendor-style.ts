// Saves a snapshot of a Mapbox style to vendor/styles/<name>.json, unmodified.
//
//   npm run vendor:style -- <owner>/<style-id> [<name>]
//
// The style is stored exactly as the Styles API returns it, so a re-run gives a
// clean diff. Never edit the snapshot; derive what you need from it.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [ref, nameArg] = process.argv.slice(2);
const token = process.env.VITE_MAPBOX_TOKEN ?? '';

if (!ref || !/^[\w-]+\/[\w-]+$/.test(ref)) {
  console.error('usage: npm run vendor:style -- <owner>/<style-id> [<name>]');
  process.exit(1);
}
if (!token.startsWith('pk.')) {
  console.error('VITE_MAPBOX_TOKEN must be a public pk. token (set it in .env)');
  process.exit(1);
}

const res = await fetch(`https://api.mapbox.com/styles/v1/${ref}?access_token=${token}`);
if (!res.ok) {
  console.error(`Styles API returned ${res.status} for ${ref}`);
  process.exit(1);
}
const text = await res.text();
const style = JSON.parse(text) as { modified?: string; sprite?: string };

const name = nameArg ?? ref.split('/')[1];
const out = join(root, 'vendor', 'styles', `${name}.json`);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, text.endsWith('\n') ? text : text + '\n');

console.log(`saved ${ref} (modified ${style.modified}) -> vendor/styles/${name}.json`);
console.log(`sprite: ${style.sprite}`);
