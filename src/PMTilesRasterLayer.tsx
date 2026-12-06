import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    LocalTileServer,
    TileScheme,
    TileServerRegistry,
    createRasterLayerState,
    type RasterLayerState,
} from '@mapconductor/js-sdk-core';
import { RasterLayer } from '@mapconductor/js-sdk-react';
import { FetchSource, PMTiles } from 'pmtiles';
import { PMTilesTileProvider } from './PMTilesTileProvider';

export interface PMTilesRasterLayerProps {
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
export function PMTilesRasterLayer({
    url,
    headers,
    tileSize,
    opacity = 1,
    visible = true,
    zIndex = 0,
    attribution,
    onError,
}: PMTilesRasterLayerProps): React.ReactElement | null {
    const tileServer = useMemo(() => TileServerRegistry.get(), []);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    // Content, not identity: headers written inline are a new object every
    // render, and reopening the archive on each would refetch it.
    const headersKey = JSON.stringify(headers ?? {});

    const [opened, setOpened] = useState<Opened | null>(null);

    useEffect(() => {
        let cancelled = false;
        let registered: string | null = null;
        setOpened(null);
        (async () => {
            const next = await Opened.open(url, JSON.parse(headersKey) as Record<string, string>, tileSize, attribution);
            if (cancelled) return;
            // `/__tiles/` URLs only resolve while the tile service worker
            // controls the page, so the layer waits for it.
            if (LocalTileServer.isServiceWorkerSupported()) {
                tileServer.startServiceWorker('/tile-sw.js');
                await tileServer.waitForController();
                if (cancelled) return;
            }
            tileServer.register(next.routeId, next.provider);
            registered = next.routeId;
            setOpened(next);
        })().catch((error: unknown) => {
            if (!cancelled) onErrorRef.current?.(error);
        });
        return () => {
            cancelled = true;
            if (registered) tileServer.unregister(registered);
        };
    }, [url, headersKey, tileSize, attribution, tileServer]);

    // Read when the layer state is made, so it never appears at the wrong
    // opacity, then pushed onto it by the effect below.
    const appearance = useRef({ opacity, visible, zIndex });
    appearance.current = { opacity, visible, zIndex };

    const state = useMemo<RasterLayerState | null>(() => {
        if (!opened) return null;
        const { header } = opened.provider;
        return createRasterLayerState({
            id: opened.routeId,
            source: {
                type: 'UrlTemplate',
                template: tileServer.urlTemplate({ routeId: opened.routeId, tileSize: opened.tileSize }),
                tileSize: opened.tileSize,
                minZoom: header.minZoom,
                maxZoom: header.maxZoom,
                attributionRules: opened.attribution ? [{ attribution: opened.attribution }] : [],
                scheme: TileScheme.XYZ,
            },
            opacity: clamp(appearance.current.opacity),
            visible: appearance.current.visible,
            zIndex: appearance.current.zIndex,
        });
    }, [opened, tileServer]);

    useEffect(() => {
        if (!state) return;
        state.opacity = clamp(opacity);
        state.visible = visible;
        state.zIndex = zIndex;
    }, [state, opacity, visible, zIndex]);

    return state ? <RasterLayer state={state} /> : null;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

const DEFAULT_TILE_SIZE = 256;

/** An archive opened for a raster layer, with what the layer needs to know about it. */
class Opened {
    readonly routeId = `pmtiles-${Math.random().toString(36).slice(2, 10)}`;

    private constructor(
        readonly provider: PMTilesTileProvider,
        readonly tileSize: number,
        readonly attribution: string | null,
    ) {}

    static async open(
        url: string,
        headers: Record<string, string>,
        tileSize: number | undefined,
        attribution: string | undefined,
    ): Promise<Opened> {
        const archive = new PMTiles(new FetchSource(url, new Headers(headers)));
        const provider = await PMTilesTileProvider.create(archive);
        const credit = attribution ?? (await metadataAttribution(archive));
        return new Opened(
            provider,
            tileSize ?? (await measureTileSize(provider)) ?? DEFAULT_TILE_SIZE,
            credit,
        );
    }
}

/** The archive's own `attribution`, or null when it has none or says nothing readable. */
async function metadataAttribution(archive: PMTiles): Promise<string | null> {
    try {
        const metadata = (await archive.getMetadata()) as { attribution?: unknown } | null;
        const value = metadata?.attribution;
        return typeof value === 'string' && value.trim() !== '' ? value : null;
    } catch {
        return null;
    }
}

/** The width of the tile at the archive's centre, at its shallowest zoom. */
async function measureTileSize(provider: PMTilesTileProvider): Promise<number | null> {
    if (typeof createImageBitmap !== 'function') return null;
    const { header } = provider;
    const z = header.minZoom;
    const n = 2 ** z;
    const x = Math.min(n - 1, Math.max(0, Math.floor(((header.centerLon + 180) / 360) * n)));
    const latitude = (Math.max(-85.0511, Math.min(85.0511, header.centerLat)) * Math.PI) / 180;
    const y = Math.min(
        n - 1,
        Math.max(0, Math.floor(((1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2) * n)),
    );
    try {
        const bytes = await provider.renderTile({ z, x, y });
        if (!bytes) return null;
        const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]));
        const width = bitmap.width;
        bitmap.close();
        return width > 0 ? width : null;
    } catch {
        return null;
    }
}
