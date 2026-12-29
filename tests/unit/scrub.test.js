// Alder scrub (TerrainMesh.scrubShares, isScrub): the map's open-wood class high up is bushes, painted by the land's shader,
// stood beside the road by Roadside and kept nearly clear of trees by Scenery.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { TerrainMesh, WorldData, Scenery } = loadGame();
const N = WorldData.TILE_N, CN = WorldData.COVER_N;
const tileAt = y => ({ tx: 0, tz: 0, key: '0,0', heights: new Float32Array(N * N).fill(y), zones: new Uint8Array(N * N).fill(WorldData.ZONE.terrain) });
const cover = (west, east) => Uint8Array.from({ length: CN * CN }, (_, k) => (k % CN < CN / 2 ? west : east));

describe('alder scrub', () => {
    test('open wood is scrub high up only, and a wood never is', () => {
        expect(TerrainMesh.isScrub(2, 1700)).toBe(true);
        expect(TerrainMesh.isScrub(2, 900)).toBe(false);
        expect(TerrainMesh.isScrub(1, 1700)).toBe(false);
    });

    test('a vertex carries its share: all in the scrub, none out of it, between at its edge', () => {
        const at = (x, y) => [x, y, 256], shares = TerrainMesh.scrubShares(tileAt(1700), cover(2, 5), new Float32Array([...at(100, 1700), ...at(256, 1700), ...at(400, 1700), ...at(100, 1300)]));
        expect(shares[0]).toBe(1);
        expect(shares[1]).toBeCloseTo(0.5, 5);
        expect(shares[2]).toBe(0);
        expect(shares[3]).toBe(0);
        expect(TerrainMesh.scrubShares(tileAt(1700), cover(5, 1), new Float32Array(at(100, 1700)))).toBeNull();
    });

    test('the land is built with it where there is some, as floats (WebGPU has no format of one byte), and without it elsewhere', () => {
        const scrub = TerrainMesh.build(tileAt(1700), cover(2, 5), 1).mesh.geometry.attributes.scrub;
        expect(scrub.array).toBeInstanceOf(Float32Array);
        expect(scrub.count).toBe(TerrainMesh.build(tileAt(1700), cover(2, 5), 1).mesh.geometry.attributes.position.count);
        expect(TerrainMesh.build(tileAt(1700), cover(5, 5), 1).mesh.geometry.attributes.scrub).toBeUndefined();
        expect(TerrainMesh.build(tileAt(900), cover(2, 5), 1).mesh.geometry.attributes.scrub).toBeUndefined();
    });

    test('fewer crown cones stand in scrub than in open wood lower down', () => {
        const high = TerrainMesh.clumps(tileAt(1700), cover(2, 2), 1).length, low = TerrainMesh.clumps(tileAt(900), cover(2, 2), 1).length;
        expect(low).toBeGreaterThan(50);
        expect(high / low).toBeGreaterThan(Scenery.SCRUB_TREES - 0.15);
        expect(high / low).toBeLessThan(Scenery.SCRUB_TREES + 0.15);
    });
});
