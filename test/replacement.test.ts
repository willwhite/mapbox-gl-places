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
    // Standard's icon expression, but for the grey-when-selected wrappers.
    const original = vendored.layers.find((l: { id: string }) => l.id === 'poi-label').layout['icon-image'];
    expect(unwrapSelected(layer.layout['icon-image'])).toEqual(original);
    expect(JSON.stringify(layer.layout['icon-image'])).toContain('["case",["==",["get","state"],"select"],"",["get","class"]]');
    expect(JSON.stringify(layer.layout['icon-image'])).toContain('"#ffffff"');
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

/** Undoes greyWhenSelected and invertAtNight: ['case', <selected…>, value, x] back to x. */
function unwrapSelected(expr: unknown): unknown {
  if (Array.isArray(expr)) {
    if (expr[0] === 'case' && expr.length === 4 && JSON.stringify(expr[1]).includes('["==",["get","state"],"select"]')) {
      return unwrapSelected(expr[3]);
    }
    return expr.map(unwrapSelected);
  }
  if (expr && typeof expr === 'object') return Object.fromEntries(Object.entries(expr).map(([k, v]) => [k, unwrapSelected(v)]));
  return expr;
}
