// Rewrites relative `.ts` imports in dist/types to `.js`, so the declarations
// work in projects that don't enable allowImportingTsExtensions.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'dist', 'types');
let changed = 0;
for (const entry of await readdir(dir, { recursive: true })) {
  if (!entry.endsWith('.d.ts')) continue;
  const file = join(dir, entry);
  const text = await readFile(file, 'utf8');
  const next = text.replace(/(from\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3');
  if (next !== text) { await writeFile(file, next); changed++; }
}
console.log(`fix-dts: rewrote imports in ${changed} declaration files`);
