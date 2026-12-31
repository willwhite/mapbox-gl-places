# Vendored styles

Unmodified snapshots of Mapbox styles, saved with
`npm run vendor:style -- <owner>/<style-id> [<name>]`. Don't edit these files, so
re-vendoring gives a clean diff.

These snapshots belong to Mapbox. They're here so the build can generate the
highlight layer, and aren't covered by this project's ISC licence.

## standard.json

- **Source:** `mapbox://styles/mapbox/standard`, production Standard.
- **Snapshot:** style `modified` 2026-12-16, fetched 2026-12-30.
- **Why:** `npm run build:replacement` copies its `poi-label` layer, and the
  config schema that layer reads, into `src/style/replacement.json`. The
  plugin draws highlighted copies of POIs on official Standard with that
  fragment. The demo's official page still loads Standard by URL, not this
  file.
- **Dependencies:** the fragment points at this snapshot's sprite, pinned by
  hash (`mapbox://sprites/mapbox/standard/dq76d6v1unmnda2rbtwx9eorl`), and the
  public glyphs.
- **Refresh when:** Standard changes how `poi-label` looks. Re-vendor, run
  `npm run build:replacement`, and check that copies still line up with the
  POIs they replace. `test/replacement.test.ts` fails if the committed fragment
  and the snapshot drift apart.
