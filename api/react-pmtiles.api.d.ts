import React from 'react';
export { PMTilesTileProvider } from '@mapconductor/js-pmtiles';

interface PMTilesRasterLayerProps {
    /** Where the archive is: an `http(s)://` URL, or a path on this site. */
    url: string;
    /** Sent with every request for the archive, for auth tokens. */
    headers?: Record<string, string>;
    /** The tiles' width in pixels; left out, it is read from a tile. */
    tileSize?: number;
    opacity?: number;
    visible?: boolean;
    zIndex?: number;
    /** The credit to show; left out, the archive's own `attribution` metadata. */
    attribution?: string;
    /** Told when the archive cannot be opened. */
    onError?: (error: unknown) => void;
}
/**
 * Shows a raster PMTiles archive (PNG, JPEG, WebP or AVIF tiles) as a raster
 * layer.
 *
 * Works on every map: the archive is read here and its tiles are handed to
 * the map through the local tile server, like any other raster layer. Only
 * the ranges a visible tile needs are read, so a remote archive can be any
 * size; the server has to support HTTP `Range` (and expose `ETag` to CORS).
 *
 * ```tsx
 * <PMTilesRasterLayer url="https://example.com/terrain.pmtiles" />
 * ```
 *
 * A vector archive (MVT tiles) has nothing to show here; give it to
 * `VectorTileLayer` as a `pmtiles://` source instead.
 *
 * android-pmtiles' `PMTilesRasterLayer` is the same component.
 */
declare function PMTilesRasterLayer({ url, headers, tileSize, opacity, visible, zIndex, attribution, onError, }: PMTilesRasterLayerProps): React.ReactElement | null;

export { PMTilesRasterLayer };
export type { PMTilesRasterLayerProps };
