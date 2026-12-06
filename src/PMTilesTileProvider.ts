import type { TileProvider, TileRequest } from '@mapconductor/js-sdk-core';
import { SharedPromiseCache, TileType, type Header, type PMTiles } from 'pmtiles';

/** The tile types a raster layer can show as they are stored. */
const RASTER_TYPES: ReadonlySet<number> = new Set([TileType.Png, TileType.Jpeg, TileType.Webp, TileType.Avif]);

const TILE_TYPE_NAMES: Record<number, string> = {
    [TileType.Unknown]: 'unknown',
    [TileType.Mvt]: 'MVT',
    [TileType.Png]: 'PNG',
    [TileType.Jpeg]: 'JPEG',
    [TileType.Webp]: 'WebP',
    [TileType.Avif]: 'AVIF',
    [TileType.Mlt]: 'MLT',
};

/** The deepest zoom a PMTiles tile id can address. */
const MAX_ZOOM = 26;

/** What an archive's tiles are, for a message. @internal */
export function pmtilesTileTypeName(tileType: number): string {
    return TILE_TYPE_NAMES[tileType] ?? `type ${tileType}`;
}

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
export class PMTilesTileProvider implements TileProvider {
    private constructor(
        /** The archive the tiles are read from. */
        readonly archive: PMTiles,
        /** Its header, as read when the provider was made. */
        readonly header: Header,
    ) {}

    /**
     * A provider for `archive`. Reads its header, which is I/O.
     *
     * @throws when the archive cannot be read, or holds no images (a vector
     *   archive is drawn with `VectorTileLayer` as a `pmtiles://` source)
     */
    static async create(archive: PMTiles): Promise<PMTilesTileProvider> {
        const header = await archive.getHeader();
        if (!RASTER_TYPES.has(header.tileType)) {
            throw new Error(
                `a ${pmtilesTileTypeName(header.tileType)} archive has no images to show; draw it with VectorTileLayer`,
            );
        }
        return new PMTilesTileProvider(archive, header);
    }

    async renderTile(request: TileRequest): Promise<Uint8Array | null> {
        const { z, x, y } = request;
        if (![z, x, y].every(Number.isInteger) || z < 0 || z > MAX_ZOOM) return null;
        const n = 2 ** z;
        if (x < 0 || y < 0 || x >= n || y >= n) return null;
        try {
            const response = await this.archive.getZxy(z, x, y);
            if (!response || response.data.byteLength === 0) return null;
            return new Uint8Array(response.data);
        } catch (error) {
            // The reader keeps a directory read that failed, so every tile
            // under it would fail the same way until the cache let it go.
            // Start the cache afresh: the next request reads it again.
            this.archive.cache = new SharedPromiseCache();
            throw error;
        }
    }
}
