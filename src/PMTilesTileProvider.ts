import {
    isRasterTileType,
    pmtilesTileTypeName,
    type PMTilesArchive,
    type PMTilesHeader,
    type TileProvider,
    type TileRequest,
} from '@mapconductor/js-sdk-core';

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
        readonly archive: PMTilesArchive,
    ) {}

    /** The archive's header, as read when it was opened. */
    get header(): PMTilesHeader {
        return this.archive.header;
    }

    /**
     * A provider for `archive`.
     *
     * @throws when the archive holds no images (a vector archive is drawn with
     *   `VectorTileLayer` as a `pmtiles://` source)
     */
    static async create(archive: PMTilesArchive): Promise<PMTilesTileProvider> {
        const { tileType } = archive.header;
        if (!isRasterTileType(tileType)) {
            throw new Error(
                `a ${pmtilesTileTypeName(tileType)} archive has no images to show; draw it with VectorTileLayer`,
            );
        }
        return new PMTilesTileProvider(archive);
    }

    async renderTile(request: TileRequest): Promise<Uint8Array | null> {
        const { z, x, y } = request;
        // The archive keeps no read that failed, so a throw here is retried
        // afresh on the map's next request.
        const tile = await this.archive.getTile(z, x, y);
        return tile && tile.length > 0 ? tile : null;
    }
}
