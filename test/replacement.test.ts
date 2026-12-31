import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildReplacement, LAYER_ID, OUTPUT, SOURCE_ID, VENDORED } from '../scripts/build-replacement.ts';

const vendored = JSON.parse(readFileSync(VENDORED, 'utf8'));
const committed = JSON.parse(readFileSync(OUTPUT, 'utf8'));

describe('replacement fragment', () => {
  it('is up to date with the vendored Standard (run npm run build:replacement)', () => {
    expect(buildReplacement(vendored)).toEqual(committed);
  });

  it('copies Standard\'s poi-label onto a GeoJSON source, overlapping', () => {
    const [layer] = committed.layers;
    expect(layer.id).toBe(LAYER_ID);
    expect(layer.source).toBe(SOURCE_ID);
    expect(layer['source-layer']).toBeUndefined();
    expect(layer.filter).toBeUndefined();
    expect(layer.layout['icon-allow-overlap']).toBe(true);
    expect(layer.layout['icon-image']).toEqual(vendored.layers.find((l: { id: string }) => l.id === 'poi-label').layout['icon-image']);
    expect(committed.sources[SOURCE_ID].type).toBe('geojson');
    expect(committed.sprite).toBe(vendored.sprite);
  });

  it('keeps only the config the layer reads, including lightPreset', () => {
    const keys = Object.keys(committed.schema);
    expect(keys).toContain('lightPreset');
    expect(keys.length).toBeLessThan(Object.keys(vendored.schema).length);
  });

  it('throws if Standard loses poi-label', () => {
    expect(() => buildReplacement({ layers: [] })).toThrow(/no poi-label/);
  });
});
