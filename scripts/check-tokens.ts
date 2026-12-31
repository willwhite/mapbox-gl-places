// Fails if a Mapbox token appears in any file git tracks or is about to track.
// Runs as the pre-commit hook and as part of `npm test`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TOKEN = /\b(pk|sk|tk)\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;

let files: string[];
try {
  // Tracked + untracked-but-not-ignored: everything a commit could include.
  files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
} catch {
  console.error('check-tokens: not a git repository');
  process.exit(1);
}

const hits: string[] = [];
for (const file of files) {
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  text.split('\n').forEach((line, i) => {
    const m = line.match(TOKEN);
    if (m) hits.push(`${file}:${i + 1}: ${m[1]}.eyJ… token`);
  });
}

if (hits.length) {
  console.error('Mapbox access token found in files that git would commit:\n  ' + hits.join('\n  '));
  console.error('Move it to .env (gitignored) and read it from import.meta.env.VITE_MAPBOX_TOKEN.');
  process.exit(1);
}
console.log(`check-tokens: ${files.length} files clean`);
