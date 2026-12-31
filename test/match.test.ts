import { describe, expect, it } from 'vitest';
import { findDrawnPoi, isPlacesId, nameContains, normalizeName, pickMatch, sharesDistinctiveWord, type Candidate } from '../src/logic/match.ts';
import { localLanguages, searchLanguage } from '../src/logic/language.ts';
import { bboxAround, haversine } from '../src/logic/geo.ts';

// Offsets a point by metres east and north, for readable test geometry.
const at = ([lng, lat]: [number, number], east: number, north: number): [number, number] =>
  [lng + east / (111320 * Math.cos((lat * Math.PI) / 180)), lat + north / 111320];

const BRUSSELS: [number, number] = [4.3525, 50.8467];
const cand = (name: string, east: number, north = 0, maki?: string): Candidate =>
  ({ mapboxId: `id:${name}:${east}`, name, maki, coordinates: at(BRUSSELS, east, north) });

describe('normalizeName', () => {
  it('ignores case, accents, punctuation and ampersands', () => {
    expect(normalizeName('Église Saint-Nicolas')).toBe('eglise saint nicolas');
    expect(normalizeName('Levi’s')).toBe(normalizeName("Levi's"));
    expect(normalizeName('Admore Hardware & Lock')).toBe('admore hardware and lock');
  });
});

describe('word rules', () => {
  it('needs a distinctive shared word', () => {
    expect(sharesDistinctiveWord('Hotel Marski', 'Marski by Scandic')).toBe(true);
    expect(sharesDistinctiveWord('New York Sunglasses', 'Aya New York')).toBe(false);
    expect(sharesDistinctiveWord('Besfren Beauty', 'Miss Beauty')).toBe(false);
  });
  it('contains whole words only', () => {
    expect(nameContains('DIWI', 'DIWI - Just Say Yes')).toBe(true);
    expect(nameContains('Area', 'Arealis')).toBe(false);
  });
});

describe('pickMatch', () => {
  const tile = (name: string, maki?: string) => ({ name, maki, coordinates: BRUSSELS });

  it('takes an identical name within 100 m, nearest first', () => {
    const m = pickMatch(tile('Vero Moda'), [cand('Vero Moda', 90), cand('Vero Moda', 20)]);
    expect(m?.rule).toBe('exact');
    expect(Math.round(m!.distance)).toBe(20);
  });

  it('rejects an identical name past 100 m (another branch)', () => {
    expect(pickMatch(tile('Leonidas'), [cand('Leonidas', 320)])).toBeNull();
  });

  it('takes a containing name within 50 m', () => {
    const m = pickMatch(tile('L’Ogenblik'), [cand('Restaurant de l’Ogenblik', 6)]);
    expect(m?.rule).toBe('contains');
  });

  it('prefers the nearest branch of a chain', () => {
    const m = pickMatch(tile('Leonidas'), [
      cand('Chocolatier Leonidas - Boulevard Anspach', 45),
      cand('Chocolatier Leonidas - Galerie du Roi', 22),
    ]);
    expect(m?.candidate.name).toBe('Chocolatier Leonidas - Galerie du Roi');
  });

  it('takes the same icon within 30 m when a distinctive word is shared', () => {
    const m = pickMatch(tile('Marski by Scandic', 'lodging'), [cand('Hotel Marski', 25, 0, 'lodging')]);
    expect(m?.rule).toBe('maki');
  });

  it('rejects matches on generic words only (spike misses)', () => {
    expect(pickMatch(tile('New York Sunglasses', 'optician'), [cand('Aya New York', 92, 0, 'optician')])).toBeNull();
    expect(pickMatch(tile('Besfren Beauty', 'shop'), [cand('Miss Beauty', 16, 0, 'shop')])).toBeNull();
    expect(pickMatch(tile('g3 art contemporain', 'art-gallery'), [cand('Dotspot', 25, 0, 'art-gallery')])).toBeNull();
  });

  it('returns null with no candidates or no name', () => {
    expect(pickMatch(tile('Anything'), [])).toBeNull();
    expect(pickMatch(tile(' – '), [cand('X', 1)])).toBeNull();
  });
});

describe('isPlacesId', () => {
  it('accepts urn:mbxpoi ids and rejects the rest', () => {
    // Real ids: Restaurant Belge (Places) and the start of Stockmann's Search Box id.
    expect(isPlacesId('dXJuOm1ieHBvaTpmZjNjNDUyOS1jN2E5LTRmZmMtYThlMC1jYjg0MWY0NDYyMjE')).toBe(true);
    expect(isPlacesId('dXJuOm1ieHJldDpRZ3VkZU1HMThGZ3ZXLURUMlA5N1VLU09RX2hHZFE4QUpsVS01STd3T3NtV3ZUSDIz')).toBe(false);
    expect(isPlacesId('not base64!')).toBe(false);
    expect(isPlacesId('')).toBe(false);
  });
});

describe('language', () => {
  it('puts local languages first, then English', () => {
    expect(searchLanguage('FI')).toBe('fi,sv,en');
    expect(searchLanguage('be')).toBe('fr,nl,de');
    expect(searchLanguage('us')).toBe('en');
    expect(searchLanguage(null)).toBe('en');
    expect(localLanguages('gb')).toEqual([]);
  });
});

describe('geo', () => {
  it('measures and boxes', () => {
    expect(Math.round(haversine(BRUSSELS, at(BRUSSELS, 100, 0)))).toBe(100);
    const [w, s, e, n] = bboxAround(BRUSSELS, 300);
    expect(haversine([w, BRUSSELS[1]], [e, BRUSSELS[1]])).toBeCloseTo(600, -1);
    expect(n - s).toBeCloseTo(600 / 111320, 6);
  });
});

describe('findDrawnPoi', () => {
  const drawn = (name: string, east: number, mapboxId: string | null = null) =>
    ({ mapboxId, name, coordinates: at(BRUSSELS, east, 0) });
  const place = { mapboxId: 'abc', name: 'Belge Bar & Bistro', coordinates: BRUSSELS };

  it('prefers the same mapbox_id', () => {
    const byId = drawn('Something else', 80, 'abc');
    expect(findDrawnPoi(place, [drawn('Belge Bar and Bistro', 5), byId])).toBe(byId);
  });
  it('falls back to the name, nearest first', () => {
    const near = drawn('Belge Bar and Bistro', 5);
    expect(findDrawnPoi(place, [drawn('Belge Bar & Bistro', 90), near])).toBe(near);
    expect(findDrawnPoi({ ...place, name: 'Belge' }, [drawn('Belge Bar & Bistro', 20)])?.name).toBe('Belge Bar & Bistro');
  });
  it('takes a nearby POI sharing a distinctive word when the names differ', () => {
    const tile = drawn('Belge Bar & Bistro', 30);
    expect(findDrawnPoi({ ...place, name: 'Restaurant Belge' }, [drawn('Bar Helsinki', 2), tile])).toBe(tile);
    expect(findDrawnPoi({ ...place, name: 'Restaurant Belge' }, [drawn('Belge Bar & Bistro', 60)])).toBeNull();
  });
  it('finds nothing for other names or far away', () => {
    expect(findDrawnPoi(place, [drawn('Café Belga', 5)])).toBeNull();
    expect(findDrawnPoi(place, [drawn('Belge Bar & Bistro', 400)])).toBeNull();
    expect(findDrawnPoi(place, [])).toBeNull();
  });
});
