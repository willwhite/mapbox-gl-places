// Picks the Search Box result that is the tile POI the user clicked, or none.
// Pure. The rules and thresholds were tuned on POIs in Helsinki,
// Brussels and New York (2026-12-30).
import { haversine } from './geo.ts';

export interface TilePoi {
  name: string;
  maki?: string;
  coordinates: [number, number];
}

export interface Candidate {
  mapboxId: string;
  name: string;
  maki?: string;
  coordinates: [number, number];
}

export type MatchRule = 'exact' | 'contains' | 'maki';

export interface Match {
  candidate: Candidate;
  rule: MatchRule;
  /** Metres from the tile POI. */
  distance: number;
}

/** Thresholds in metres for each rule. */
export const MATCH_DISTANCE: Record<MatchRule, number> = { exact: 100, contains: 50, maki: 30 };

/**
 * Words too common to show two names are the same place. Kept short on
 * purpose: they only stop a shared word from counting, never block a match on
 * an identical name.
 */
const GENERIC = new Set(
  ('the and of de la le les du des et a an y el los las il di da der die das van het en ' +
   'new york nyc brussels bruxelles brussel helsinki london paris berlin ' +
   'hotel hotels hotelli restaurant ravintola bar cafe cafeteria coffee beauty salon ' +
   'store shop shops spa inn suites collection grand place city center centre')
    .split(' '),
);

/** Lower-case, no accents, punctuation as spaces, "&" as "and". */
export function normalizeName(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function words(s: string): string[] {
  return normalizeName(s).split(' ').filter(Boolean);
}

/** True if the names share a word that isn't generic. */
export function sharesDistinctiveWord(a: string, b: string): boolean {
  const B = new Set(words(b).filter((w) => !GENERIC.has(w)));
  return words(a).some((w) => !GENERIC.has(w) && B.has(w));
}

/** True if one normalised name contains the other as whole words. */
export function nameContains(a: string, b: string): boolean {
  const x = ` ${normalizeName(a)} `;
  const y = ` ${normalizeName(b)} `;
  return x.trim() !== '' && y.trim() !== '' && (x.includes(y) || y.includes(x));
}

/**
 * The first rule that finds a candidate, nearest first within each rule:
 *  1. exact: identical normalised name within 100 m
 *  2. contains: one name contains the other, within 50 m, sharing a distinctive word
 *  3. maki: the same icon within 30 m, sharing a distinctive word
 */
export function pickMatch(tile: TilePoi, candidates: Candidate[]): Match | null {
  const name = normalizeName(tile.name);
  if (!name) return null;
  const scored = candidates
    .map((candidate) => ({ candidate, distance: haversine(tile.coordinates, candidate.coordinates) }))
    .sort((a, b) => a.distance - b.distance);

  const find = (rule: MatchRule, test: (c: Candidate) => boolean): Match | null => {
    const hit = scored.find((s) => s.distance <= MATCH_DISTANCE[rule] && test(s.candidate));
    return hit ? { ...hit, rule } : null;
  };

  return (
    find('exact', (c) => normalizeName(c.name) === name)
    ?? find('contains', (c) => nameContains(tile.name, c.name) && sharesDistinctiveWord(tile.name, c.name))
    ?? find('maki', (c) => !!tile.maki && c.maki === tile.maki && sharesDistinctiveWord(tile.name, c.name))
  );
}

/**
 * True for ids Places Details accepts: base64url of `urn:mbxpoi:…`. Search Box
 * also returns other kinds, such as `urn:mbxret:…`, which Details rejects.
 */
export function isPlacesId(mapboxId: string): boolean {
  try {
    const b64 = mapboxId.replace(/-/g, '+').replace(/_/g, '/');
    return atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')).startsWith('urn:mbxpoi:');
  } catch {
    return false;
  }
}
