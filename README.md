# @mapconductor/react-pmtiles

[PMTiles](https://github.com/protomaps/PMTiles) support for the MapConductor React SDK: spec
versions 3 and 2 (v2 is deprecated upstream but still found; version 1 is refused). An archive is
read a range at a time with HTTP `Range` requests, so it can be any size and is never downloaded
whole. The reader is `PMTilesArchive` in `@mapconductor/js-sdk-core` -- no third-party code.

- **Raster archives** (PNG, JPEG, WebP) are shown with `PMTilesRasterLayer` inside any provider
  map view (`react-for-googlemaps`, `react-for-maplibre`, `react-for-leaflet`, …). The tiles are
  handed to the map through MapConductor's local tile server, as they are stored.
- **Vector archives** (MVT) are drawn with `VectorTileLayer` from `@mapconductor/react-vectortile`,
  whose style names the archive with a `pmtiles://` URL.

React Native support is not yet available — this package is web-only for now.

## Demo

[![A Protomaps vector basemap of Florence, read from a PMTiles archive](https://raw.githubusercontent.com/MapConductor/react-pmtiles/develop/docs/images/demo.jpg)](https://demo-react.mapconductor.com/maplibre/pmtiles/en)

The [live demo](https://demo-react.mapconductor.com/maplibre/pmtiles/en) reads two archives straight from
[pmtiles.io](https://pmtiles.io): "Vector" draws a Protomaps basemap of Florence through `VectorTileLayer` and a
`pmtiles://` source (shown above); "Raster" lays USGS imagery of Mount Whitney over the map with
`PMTilesRasterLayer`. The provider can be switched at the top of the page.

## Install

```bash
npm install @mapconductor/react-pmtiles
```

## Raster layer

```tsx
import { PMTilesRasterLayer } from '@mapconductor/react-pmtiles';

<MapLibreMapView state={state}>
  <PMTilesRasterLayer url="https://example.com/imagery.pmtiles" />
</MapLibreMapView>
```

| Prop | Default | |
|---|---|---|
| `url` | — | the archive's URL (absolute, or relative to the page) |
| `headers` | — | sent with every request for the archive |
| `tileSize` | read from a tile | the tiles' width in pixels |
| `opacity` / `visible` / `zIndex` | `1` / `true` / `0` | |
| `attribution` | the archive's own `attribution` metadata | the credit to show |
| `onError` | — | told when the archive cannot be opened |

The layer takes its zoom range from the archive's header. Where the archive has no tile, the map
gets a transparent one; a read that fails is retried.

The server has to answer `Range` requests and allow them cross-origin (CORS, with the `Range`
request header and the `ETag` response header allowed). Most object stores and CDNs do.

## Vector archives

Name the archive in the style the way MapLibre does:

```json
"sources": {
  "protomaps": { "type": "vector", "url": "pmtiles://https://example.com/basemap.pmtiles" }
}
```

and draw it with `VectorTileLayer`. The source's zoom range and bounds come from the archive's
header unless the style sets them. With `asBasemap` on MapLibre, Mapbox or MapTiler, the archive's
tiles are served to the map from the local tile server, so the same style works on every map.

## License

Apache-2.0
