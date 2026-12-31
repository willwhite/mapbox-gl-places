// Generates src/style/replacement.json: the style fragment the plugin adds as
// its own import to draw highlighted copies of Standard POIs (hide and
// and replace, because Standard's `poi` featureset only supports `hide`).
//
//   npm run build:replacement
//
// It copies production Standard's `poi-label` from the vendored snapshot,
// feeds it from a GeoJSON source, lets copies overlap, and adds highlight
// paint keyed on a `state` property. Only the schema entries the layer reads
// are kept, and the plugin copies their values from the basemap at runtime.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Json = Record<string, any>;

export const SOURCE_ID = 'highlights';
export const LAYER_ID = 'poi-highlight';
/** Lets the plugin hear clicks on copies, which aren't in Standard's `poi` featureset. */
export const FEATURESET_ID = 'copies';

const night = (day: string, dark: string) => ['match', ['config', 'lightPreset'], ['dusk', 'night'], dark, day];

const SELECTED = ['==', ['get', 'state'], 'select'];
const isRef = (x: unknown, ...ref: string[]) => Array.isArray(x) && x.length === 2 && x[0] === ref[0] && x[1] === ref[1];

/**
 * Rewrites the colour rules in `icon-image` so a selected copy matches none
 * of them: the class, and icon names compared with `==` or `in`, read as ''
 * when selected. The icon itself still comes from the icon name, and the
 * plain marker still hides its glyph.
 */
function greyWhenSelected(expr: unknown): unknown {
  if (expr && typeof expr === 'object' && !Array.isArray(expr)) {
    // The `image` expression's params, where the colours are.
    return Object.fromEntries(Object.entries(expr).map(([k, v]) => [k, greyWhenSelected(v)]));
  }
  if (!Array.isArray(expr)) return expr;
  const blank = (x: unknown) => ['case', SELECTED, '', x];
  const out = expr.map(greyWhenSelected);
  if (expr[0] === 'match' && isRef(expr[1], 'get', 'class')) out[1] = blank(expr[1]);
  // `== "marker"` isn't a colour rule: it hides the plain marker's glyph.
  if ((expr[0] === '==' || expr[0] === 'in') && expr.length === 3 && expr[2] !== 'marker') {
    for (const i of [1, 2]) {
      if (isRef(expr[i], 'get', 'class') || isRef(expr[i], 'var', 'icon_name')) out[i] = blank(expr[i]);
    }
  }
  return out;
}

/**
 * At dusk and night the selected label is white, so its icon inverts to
 * match: a white circle behind Standard's dark glyph, in place of grey.
 * Only where Standard draws icons on circles, its default.
 */
function invertAtNight(iconImage: unknown): void {
  const image = Array.isArray(iconImage) ? iconImage[iconImage.length - 1] : null;
  const params = Array.isArray(image) && image[0] === 'image' ? image[2]?.params : null;
  if (!params?.background) throw new Error('build-replacement: poi-label icon has no background param to invert');
  params.background = ['case',
    ['all', SELECTED,
      ['match', ['config', 'lightPreset'], ['dusk', 'night'], true, false],
      ['==', ['config', 'backgroundPointOfInterestLabels'], 'circle']],
    '#ffffff',
    params.background];
}

/** Builds the fragment from a Standard style. Pure, so the test can check the committed file. */
export function buildReplacement(standard: Json): Json {
  const source = standard.layers?.find((l: Json) => l.id === 'poi-label');
  if (!source) throw new Error('build-replacement: no poi-label layer in the vendored Standard style');
  const layer = structuredClone(source);
  layer.id = LAYER_ID;
  layer.source = SOURCE_ID;
  delete layer['source-layer'];
  delete layer.filter; // the plugin decides what to copy
  delete layer.minzoom;
  layer.layout['icon-allow-overlap'] = true;
  layer.layout['text-allow-overlap'] = true;

  // The selected copy's icon is Standard's plain grey, whatever the POI's
  // class: the colour rules read the class and a few icon names, so give
  // them neither when selected. Layout can't read feature-state; a selected
  // copy is always newly written, so the property is enough.
  layer.layout['icon-image'] = greyWhenSelected(layer.layout['icon-image']);
  invertAtNight(layer.layout['icon-image']);

  const original = layer.paint ?? {};
  // Same look as the feature-state highlight a style with ids would draw: dark text
  // (white at night) and a heavier outline for the selected POI, and a
  // purple tint for recently viewed places.
  // The plugin sets `state` as feature-state, so a change of state repaints
  // without reloading the source; the property is the state when written.
  const state = ['coalesce', ['feature-state', 'state'], ['get', 'state']];
  layer.paint = {
    ...original,
    'text-color': ['match', state,
      'select', night('#0b0f19', '#ffffff'),
      'viewed', night('#6b3fa0', '#d9c2ff'),
      original['text-color']],
    'text-halo-width': ['match', state, 'select', 2.2, original['text-halo-width'] ?? 1],
  };

  const text = JSON.stringify(layer);
  const configs = [...new Set([...text.matchAll(/\["config","([A-Za-z]+)"/g)].map((m) => m[1]))].sort();
  const schema: Json = {};
  for (const key of configs) {
    if (!standard.schema?.[key]) throw new Error(`build-replacement: poi-label reads config "${key}", which isn't in the schema`);
    schema[key] = standard.schema[key];
  }

  return {
    version: 8,
    metadata: { 'mapbox:places': { from: standard.id ?? 'standard', modified: standard.modified } },
    schema,
    sprite: standard.sprite,
    glyphs: standard.glyphs,
    sources: { [SOURCE_ID]: { type: 'geojson', promoteId: 'key', data: { type: 'FeatureCollection', features: [] } } },
    layers: [layer],
    featuresets: {
      [FEATURESET_ID]: { selectors: [{ layer: LAYER_ID, properties: { key: ['get', 'key'] } }] },
    },
  };
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const VENDORED = join(root, 'vendor', 'styles', 'standard.json');
export const OUTPUT = join(root, 'src', 'style', 'replacement.json');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const standard = JSON.parse(await readFile(VENDORED, 'utf8'));
  const out = buildReplacement(standard);
  await writeFile(OUTPUT, JSON.stringify(out, null, 2) + '\n');
  console.log(`wrote ${OUTPUT} (${Object.keys(out.schema).length} config keys, sprite ${out.sprite})`);
}
