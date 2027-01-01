# mapbox-gl-places

A Mapbox GL JS plugin that opens a place card when you click a point of
interest on [Mapbox Standard](https://docs.mapbox.com/map-styles/standard/guides/).
The card shows Mapbox Places details: address, phone, website, hours,
amenities and photos.

It works anywhere Standard shows POIs.
**[Try the demo](https://willwhite.github.io/mapbox-gl-places/)**: it opens in
Helsinki, and you can pan anywhere.

> **Unofficial.** This is a personal project, not a Mapbox product, and isn't
> supported by Mapbox. It's at 0.x: the API may change between minor versions.
> It uses the Places API, which is in Public Preview.

**It makes billable requests with your access token** on every card open. See
[Billing and token scopes](#billing-and-token-scopes).

## Use it

```bash
npm install mapbox-gl-places
```

```js
import mapboxgl from 'mapbox-gl';
import MapboxPlaces from 'mapbox-gl-places';

const map = new mapboxgl.Map({
  container: 'map',
  accessToken: 'pk.…',
  style: 'mapbox://styles/mapbox/standard',
});
map.addControl(new MapboxPlaces());
```

Or without a bundler, after GL JS:

```html
<script src="https://unpkg.com/mapbox-gl-places@0/dist/mapbox-places.umd.js"></script>
<script>
  map.addControl(new MapboxPlaces.MapboxPlaces());
</script>
```

The plugin finds the token in this order: the `accessToken` option, the token
passed to the `Map`, then `window.mapboxgl.accessToken`. A bundled app that
sets `mapboxgl.accessToken` on the imported module should pass the token to
the `Map` or the plugin, because the plugin can't see GL JS's module.

### Options

| Option | Default | |
|---|---|---|
| `accessToken` | see above | |
| `importId` | found | The id Standard is imported under. The plugin finds it on its own: the import with a `poi` featureset, preferring `basemap`, the id GL gives Standard when it's the map's style URL. It follows `setStyle` too. |
| `search` | `true` | Find POIs that have no `mapbox_id` with Search Box. `{ language: 'fi' }` fixes the search language. `false` turns it off: those POIs get a "No details found" card. |
| `theme` | `'map'` | Card colours. `'map'` follows Standard's `lightPreset`. |
| `card` | | `compactBreakpoint`, `attributes`, `maxAttributes` and `render`. |
| `injectCss` | `true` | Set `false` and load `mapbox-gl-places/style.css` yourself. |
| `permalink` | `false` | Keep the open card in the URL fragment, so a copied link opens it again. Needs a named map `hash`. See below. |
| `miniMap` | `false` | Show a small 3D map in the card with the place's building, its entrance and its driving access point. See below. |

### Events and methods

`places.on(type, listener)`, `off` and `once`, with these events:
- `open`: `{ place, tile, mapboxId, via }`. `via` is `'tile'`, `'search'`,
  `'none'` or `'id'`.
- `close`.
- `hover`: `{ tile, mapboxId }`.
- `request`: `{ api, units }`. Fires before every billable request.
- `error`: `{ api, status, error }`.

There are also these methods:
- `places.open(mapboxId)` opens a card without a click, and highlights the
  place on the map: the POI if the map draws it, otherwise the plugin's own
  pin, as for a link.
- `places.close()` closes it.
- `places.remove()` takes the plugin off the map.

### Links to a card

It's off by default. With `permalink: true`, the plugin adds the open card's
Places id to the URL fragment, as `place=<id>`, and removes it when the card
closes. Pass a string, such as `permalink: 'poi'`, to name the parameter
yourself. It updates the URL in place, without adding to the browser history.

When the page loads with that parameter, the plugin opens the card, centres
the map on the place at zoom 17 beside the card, and highlights the POI. If the
map doesn't draw a POI for the place there, because nearby labels hide it or
Places puts it far from the map's icon, the plugin draws its own pin at the
place instead. The place decides the view, over any position in the map's
hash, so the link shows the place on any screen size.

The map's `hash` option has to be named to share the fragment, such as
`hash: 'map'`, which gives URLs like `#map=17/60.17/24.94&place=…`. With
`hash: true`, GL rewrites the whole fragment whenever the map moves, so
adding the plugin with `permalink` throws:

```js
const map = new mapboxgl.Map({ container: 'map', style: 'mapbox://styles/mapbox/standard', hash: 'map' });
map.addControl(new MapboxPlaces({ permalink: true }));
```

A card with no details found has no Places id, so it isn't kept in the URL.

### Mini map

With `miniMap: true`, the card shows a small pitched Standard map at its
bottom, below the busyness chart and amenities. It uses the main map's light
preset, so it matches. On it:

- **The building** is in Standard's selected colour. The plugin gives the
  building `select` in Standard's `buildings` featureset, by the
  `building.mapbox_standard_id` in the Details response, so no footprint
  request is needed. It works on official Standard.
- **A door** marks the entrance, the `walking` routable point, and **a car**
  the `driving` one. A point the response doesn't have is left out. The key
  under the map calls them "Entrance" and "Driving access".

Clicking the mini map, or pressing Enter or Space on it, centres the main map
on the POI beside the card. The mini map itself doesn't pan or zoom. It has
no attribution or logo of its own: the main map beside it shows them.

It makes no extra Places requests: everything comes from the Details response
the card already fetches. It is one more GL map, made the first time a card
opens and reused for every card after that, so the page holds at most one
extra WebGL context. Its tiles count as map loads on your token. It's left out
of the bottom sheet on maps narrower than `card.compactBreakpoint`, and out of
a card drawn by `card.render`.

```js
map.addControl(new MapboxPlaces({ miniMap: true }));
```

## How it finds the place

- **The tile has a `mapbox_id`.** Official Standard doesn't expose one yet;
  when a style does, the plugin uses it and makes one Places Details request.
- **It doesn't.** This is official Standard today. The plugin searches Search
  Box `/forward` for the POI's name within about 300 m, then picks a match by
  name, distance and icon. The first search is in English. If that misses, it
  tries once more in the local languages of the country the results came from.
  On a match it makes one Details request. In our checks about three POIs in
  four matched. The rest get a "No details found" card with a "Suggest an
  edit" link.

On official Standard the `poi` featureset can only hide a POI, so the
selected POI is shown differently there. The plugin hides it and draws a
highlighted copy in its own import, using Standard's own icons in grey with
bold text, so every selected place looks the same. At dusk and night it's
inverted: a white icon with white text. Hovering only
changes the cursor; there's no hover highlight on official Standard. Updating
the copy relies on a private GL JS call, `map.style.getSource(id, scope)`. If
that call goes away, the copy updates more slowly.

GL fades labels in and out over 300 ms, so a new copy would fade in. The
plugin pauses that fade while the copy is swapped in or out, so the highlight
changes in one frame. That writes GL's private `_fadeDuration`, and only while
the camera is still. While the map moves, or if GL drops that field, the copy
fades in as usual.

## Limitations

- **Mapbox Standard only.** The plugin listens to Standard's `poi`
  featureset. On any other style it does nothing and logs one warning.
- **Not every POI gets details.** Standard's POIs don't carry a Places id yet,
  so the plugin has to find each one with Search Box. In our checks in
  Helsinki, Brussels and New York, about three in four matched; elsewhere the
  rate depends on Places coverage there. The rest get a "No details found"
  card with the tile's name and category. Rarely, it can match the
  wrong place, such as a business inside the one you clicked.
- **No hover highlight** on official Standard, only the pointer cursor.
- **Private GL JS internals.** The highlight copy reads a few GL JS internals,
  each with a fallback. A GL JS release that changes them may make highlights
  slower or plainer until the plugin catches up. CI tests every change on GL
  JS 3.23.0 and the latest.
- **Places API in Public Preview.** Its responses may change without notice.

## Billing and token scopes

The plugin makes billable requests with your token:
- Places Details on every card open.
- Search Box on official Standard: one or two requests per open.
- A link with `permalink` opens its card with one Details request and no
  search.

The token needs those APIs' scopes. Check the
[pricing](https://www.mapbox.com/pricing) and the API docs for
[Places](https://docs.mapbox.com/api/search/details/),
and [Search Box](https://docs.mapbox.com/api/search/search-box/) before you
ship it.
Listen to the `request` event to count requests.

## Develop

```bash
cp .env.example .env   # set VITE_MAPBOX_TOKEN to a public pk. token
npm install
npm run dev            # demo at http://localhost:5173
```

Never commit a token. The pre-commit hook runs `npm run check:tokens`.

The demo has two pages:
- `/`: official Standard. Cards come from Search Box, and highlights are
  copies.
- `/umd.html`: the built UMD bundle with GL JS from the CDN. Run
  `npm run build` first.

Other scripts:
- `npm test`: the token check and unit tests.
- `npm run typecheck`.
- `npm run build`: writes `dist/` with the ESM and UMD bundles, the types and
  `style.css`.
- `npm run test:types`: type-checks a consumer against `dist/types`.
- `npm run build:demo`: builds the library, then the demo as a static site in
  `site/`. Pushes to `main` publish it to GitHub Pages, with the token in the
  `MAPBOX_DEMO_TOKEN` repository secret.
- `npm run check:size`: fails if a built file is over its gzipped budget.
- `npm run test:e2e`: opens the demo in headless Chromium with Playwright and
  clicks a POI, against the live APIs with the token in `.env`. Run
  `npx playwright install chromium` once first. CI runs it on GL JS 3.23.0 and
  the latest, with the token in the `MAPBOX_TOKEN` repository secret.
- `npm run build:replacement`: regenerates `src/style/replacement.json`, the
  highlight copy layer, from `vendor/styles/standard.json`.
- `npm run vendor:style -- <owner>/<style-id> [<name>]`: saves a style
  snapshot.

## Licence

ISC for this project's code. See [LICENSE](LICENSE). The Mapbox Standard
style snapshot in `vendor/styles/`, and the layer generated from it in
`src/style/replacement.json`, belong to Mapbox and aren't covered by that
licence.
