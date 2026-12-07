import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { PMTilesArchive } from '@mapconductor/js-sdk-core';
import { buildEntries } from './support/build.mjs';

// A raster archive's tiles go out as stored; a vector one is refused; a spot
// with no tile is null (the server's transparent tile) and a failed read
// throws (the server's 503) -- and the next read after a failure reads again.
const { provider: providerModule } = await buildEntries('provider-tests', {
    provider: 'src/PMTilesTileProvider.ts',
});
const { PMTilesTileProvider } = providerModule;

// ─── A PMTiles v3 archive, written here ──────────────────────────────────────

function varints(values) {
    const out = [];
    for (let value of values) {
        while (value >= 0x80) {
            out.push((value % 0x80) | 0x80);
            value = Math.floor(value / 0x80);
        }
        out.push(value);
    }
    return Uint8Array.from(out);
}

/** tiles: [{ z, x, y, bytes }]; one root directory, no leaves. */
function writeArchive(tiles, { tileType = 2, internalGzip = false, metadata = {} } = {}) {
    const entries = tiles
        .map((tile) => ({ id: PMTilesArchive.zxyToTileId(tile.z, tile.x, tile.y), bytes: tile.bytes }))
        .sort((a, b) => a.id - b.id);
    let offset = 0;
    const placed = entries.map((entry) => {
        const at = offset;
        offset += entry.bytes.length;
        return { ...entry, offset: at };
    });
    let last = 0;
    const directory = varints([
        placed.length,
        ...placed.map((entry) => {
            const delta = entry.id - last;
            last = entry.id;
            return delta;
        }),
        ...placed.map(() => 1),
        ...placed.map((entry) => entry.bytes.length),
        ...placed.map((entry) => entry.offset + 1),
    ]);
    const root = internalGzip ? new Uint8Array(gzipSync(directory)) : directory;
    const json = new TextEncoder().encode(JSON.stringify(metadata));
    const meta = internalGzip ? new Uint8Array(gzipSync(json)) : json;
    const data = new Uint8Array(offset);
    for (const entry of placed) data.set(entry.bytes, entry.offset);

    const header = new DataView(new ArrayBuffer(127));
    new Uint8Array(header.buffer).set(new TextEncoder().encode('PMTiles'), 0);
    header.setUint8(7, 3);
    const rootOffset = 127;
    const metaOffset = rootOffset + root.length;
    const dataOffset = metaOffset + meta.length;
    const longs = [rootOffset, root.length, metaOffset, meta.length, 0, 0, dataOffset, data.length, placed.length, placed.length, placed.length];
    longs.forEach((value, i) => header.setBigUint64(8 + i * 8, BigInt(value), true));
    header.setUint8(96, 1); // clustered
    header.setUint8(97, internalGzip ? 2 : 1);
    header.setUint8(98, 1); // tiles stored as they are
    header.setUint8(99, tileType);
    const zooms = tiles.map((tile) => tile.z);
    header.setUint8(100, Math.min(...zooms));
    header.setUint8(101, Math.max(...zooms));
    header.setInt32(102, -180e7, true);
    header.setInt32(106, -85e7, true);
    header.setInt32(110, 180e7, true);
    header.setInt32(114, 85e7, true);
    header.setUint8(118, Math.min(...zooms));

    const archive = new Uint8Array(dataOffset + data.length);
    archive.set(new Uint8Array(header.buffer), 0);
    archive.set(root, rootOffset);
    archive.set(meta, metaOffset);
    archive.set(data, dataOffset);
    return archive;
}

/** A `PMTilesByteSource` over bytes in memory; `failNext` makes reads throw. */
function memorySource(bytes) {
    const source = {
        reads: 0,
        failNext: 0,
        key: 'memory',
        async read(offset, length) {
            source.reads += 1;
            if (source.failNext > 0) {
                source.failNext -= 1;
                throw new Error('network down');
            }
            return bytes.slice(offset, offset + length);
        },
    };
    return source;
}

const png = (marker) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, marker]);

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('PMTilesTileProvider', () => {
    it('serves a tile exactly as stored', async () => {
        const tiles = [
            { z: 0, x: 0, y: 0, bytes: png(1) },
            { z: 1, x: 1, y: 0, bytes: png(2) },
            { z: 2, x: 3, y: 1, bytes: png(3) },
        ];
        for (const internalGzip of [false, true]) {
            const archive = await PMTilesArchive.open(memorySource(writeArchive(tiles, { internalGzip })));
            const provider = await PMTilesTileProvider.create(archive);
            for (const tile of tiles) {
                assert.deepEqual(await provider.renderTile(tile), tile.bytes);
            }
            assert.equal(provider.header.minZoom, 0);
            assert.equal(provider.header.maxZoom, 2);
        }
    });

    it('answers null where the archive has no tile, and outside the world', async () => {
        const archive = await PMTilesArchive.open(memorySource(writeArchive([
            { z: 0, x: 0, y: 0, bytes: png(1) },
            { z: 1, x: 0, y: 0, bytes: png(2) },
        ])));
        const provider = await PMTilesTileProvider.create(archive);
        assert.equal(await provider.renderTile({ z: 1, x: 1, y: 1 }), null);
        assert.equal(await provider.renderTile({ z: 1, x: 2, y: 0 }), null);
        assert.equal(await provider.renderTile({ z: 5, x: 0, y: 0 }), null);
        assert.equal(await provider.renderTile({ z: -1, x: 0, y: 0 }), null);
    });

    it('refuses a vector archive', async () => {
        const archive = await PMTilesArchive.open(memorySource(writeArchive([{ z: 0, x: 0, y: 0, bytes: png(1) }], { tileType: 1 })));
        await assert.rejects(PMTilesTileProvider.create(archive), /MVT archive has no images/);
    });

    it('throws a failed read, and reads again on the next request', async () => {
        const bytes = writeArchive([{ z: 0, x: 0, y: 0, bytes: png(7) }]);
        const source = memorySource(bytes);
        const provider = await PMTilesTileProvider.create(await PMTilesArchive.open(source));
        source.failNext = 1;
        await assert.rejects(provider.renderTile({ z: 0, x: 0, y: 0 }), /network down/);
        assert.deepEqual(await provider.renderTile({ z: 0, x: 0, y: 0 }), png(7));
    });
});

describe('PMTilesArchive.zxyToTileId (the reader the provider uses)', () => {
    it('numbers tiles the way the PMTiles spec does', () => {
        const vectors = [
            [[0, 0, 0], 0],
            [[1, 0, 0], 1],
            [[1, 0, 1], 2],
            [[1, 1, 1], 3],
            [[1, 1, 0], 4],
            [[2, 0, 0], 5],
            [[12, 3423, 1763], 19078479],
        ];
        for (const [[z, x, y], id] of vectors) assert.equal(PMTilesArchive.zxyToTileId(z, x, y), id, `${z}/${x}/${y}`);
    });
});
