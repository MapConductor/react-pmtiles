import React from 'react';
import { TileProvider, PMTilesArchive, PMTilesHeader, TileRequest } from '@mapconductor/js-sdk-core';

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

/**
 * Serves the image tiles of a raster archive through the local tile server.
 *
 * The tile goes out as it is stored -- PNG, JPEG, WebP or AVIF -- so nothing
 * is decoded or drawn here. Where the archive has no tile the provider
 * returns null, which the server answers with a transparent tile; a read that
 * failed is thrown, which the server answers with 503 so the map asks again.
 *
 * android-pmtiles' `PMTilesTileProvider` is the same class.
 */
declare class PMTilesTileProvider implements TileProvider {
    /** The archive the tiles are read from. */
    readonly archive: PMTilesArchive;
    private constructor();
    /** The archive's header, as read when it was opened. */
    get header(): PMTilesHeader;
    /**
     * A provider for `archive`.
     *
     * @throws when the archive holds no images (a vector archive is drawn with
     *   `VectorTileLayer` as a `pmtiles://` source)
     */
    static create(archive: PMTilesArchive): Promise<PMTilesTileProvider>;
    /**
     * @param signal aborted when the map stops waiting, and the range read
     *   with it. Chromium does not report the map's own aborts to the tile
     *   server, so there it fires only when the 5 s wait runs out.
     */
    renderTile(request: TileRequest, signal?: AbortSignal): Promise<Uint8Array | null>;
}

export { PMTilesRasterLayer, PMTilesTileProvider };
export type { PMTilesRasterLayerProps };
