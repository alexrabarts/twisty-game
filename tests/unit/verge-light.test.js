// The strip of ground beside the road (RoadMesh.edgeWorks' apron) is lit and coloured as the land it runs into: it read as
// a paler strip with a hard line at its edge (scheidegg-innertkirchen km 13.8).
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { THREE, RoadMesh, TerrainMesh, WorldData } = loadGame();

describe('the ground beside the road', () => {
    test('takes the light of the land as the land mesh has it', () => {
        const m = WorldData.CELL_M, side = 6, h = (x, z) => 500 + Math.max(0, x - 18) * 0.8 + 3 * Math.sin(z / 9);
        const at = (i, j) => j * side + i, positions = [], index = [];
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) positions.push(i * m, h(i * m, j * m), j * m);
        for (let j = 0; j < side - 1; j++) for (let i = 0; i < side - 1; i++) index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
        const mesh = new THREE.BufferGeometry();
        mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        mesh.setIndex(index);
        mesh.computeVertexNormals();
        const light = RoadMesh.landLight(h);
        for (let j = 1; j < side - 1; j++) for (let i = 1; i < side - 1; i++) {
            const n = light(i * m, j * m);
            [0, 1, 2].forEach(c => expect(n[c]).toBeCloseTo(mesh.attributes.normal.array[at(i, j) * 3 + c], 4));
        }
        // Flat at 14 m, and already leaning away from the bank that starts at 18 m
        expect(light(14, 16)[0]).toBeLessThan(-0.05);
        expect(RoadMesh.landLight((x, z) => (x > 20 ? null : 5))(14, 16)).toBeNull();
    });

    test('takes the scrub of the land, over a tile edge too', () => {
        const n = WorldData.TILE_N, tile = tx => ({ tx, tz: 0, heights: new Float32Array(n * n).fill(1500), zones: new Uint8Array(n * n) });
        const tiles = new Map([['0,0', tile(0)], ['1,0', tile(1)]]);
        const covers = new Map([['0,0', new Uint8Array(WorldData.COVER_N ** 2).fill(2)], ['1,0', new Uint8Array(WorldData.COVER_N ** 2).fill(5)]]);
        const m = WorldData.TILE_M, at = [m / 2, 1500, m / 2, m * 1.5, 1500, m / 2, m / 2, 1500, m / 2];
        const shares = TerrainMesh.sharesAt(k => tiles.get(k) || null, k => covers.get(k) || null, at, 2);
        expect(shares[0]).toBeGreaterThan(0.9);
        // (the land's alone: the walls and the stone after the first `count` take none)
        expect([shares[1], shares[2]]).toEqual([0, 0]);
        expect(TerrainMesh.sharesAt(k => tiles.get(k) || null, () => covers.get('1,0'), at, 3)).toBeNull();
    });
});
