// The woods past the modelled trees: the crown clumps of a tile (js/world/terrainmesh.js) and the trees on the land past
// the tiles (js/world/farwoods.js)
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

const { TerrainMesh, WorldData, Scenery, LandShade } = loadGame();
const { FarWoods } = new Function('THREE', 'WorldData', 'TerrainMesh', 'Scenery', 'LandShade', `${loadScript('world/farwoods.js')}\nreturn { FarWoods };`)(realThree(), WorldData, TerrainMesh, Scenery, LandShade);
const N = WorldData.TILE_N, CN = WorldData.COVER_N, Z = WorldData.ZONE;
const tileOf = (height, zone = () => Z.terrain) => {
    const heights = new Float32Array(N * N), zones = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { heights[j * N + i] = height(i, j); zones[j * N + i] = zone(i, j); }
    return { tx: 0, tz: 0, key: '0,0', heights, zones };
};
const forest = new Uint8Array(CN * CN).fill(1);
// The base of each clump as built: [x, y, z]
const bases = mesh => {
    const p = mesh.geometry.attributes.position, c = mesh.geometry.attributes.clump, out = [];
    for (let i = 0; i < c.count; i++) if (c.getZ(i) > 0 && (i === 0 || c.getX(i) !== c.getX(i - 1) || c.getY(i) !== c.getY(i - 1))) out.push([c.getX(i), p.getY(i + 1), c.getY(i)]);
    return out;
};

describe('the clumps of a tile', () => {
    test('stand on the land as drawn, also where the land at a cliff is laid back', () => {
        const mesh = TerrainMesh.build(tileOf(i => (i < 32 ? 1500 : 1360)), forest, 1).mesh, p = mesh.geometry.attributes.position, side = (N - 1) / 2 + 1;
        const list = bases(mesh);
        expect(list.length).toBeGreaterThan(300);
        for (const [x, y, z] of list) {
            const a = Math.min(side - 2, Math.floor(x / 16)), b = Math.min(side - 2, Math.floor(z / 16));
            const around = [0, 1, side, side + 1].map(o => p.getY(b * side + a + o));
            expect(y).toBeGreaterThanOrEqual(Math.min(...around) - 1.6);
            expect(y).toBeLessThanOrEqual(Math.max(...around) - 1.4);
        }
    });

    test('keep a node clear of a road', () => {
        const list = TerrainMesh.clumps(tileOf(() => 1000, i => (i === 30 ? Z.road : Z.terrain)), forest, 0);
        expect(list.length).toBeGreaterThan(300);
        for (const c of list) expect(Math.abs(c.x - 30 * WorldData.CELL_M)).toBeGreaterThan(WorldData.CELL_M);
    });
});

describe('the woods past the tiles', () => {
    test('stand where the tile has its clumps, so one that comes in shows no change', () => {
        const places = list => list.map(c => `${c.x.toFixed(2)},${c.z.toFixed(2)},${c.h.toFixed(2)}`);
        const own = places(TerrainMesh.clumps(tileOf(() => 1000), forest, 1)), far = new Set(places(FarWoods.sites(0, 0, forest, () => 1000)));
        expect(own.length).toBeGreaterThan(300);
        for (const place of own) expect(far.has(place)).toBe(true);
    });

    test('none over the tree line, off the land or out of a wood', () => {
        expect(FarWoods.sites(0, 0, forest, () => 2400)).toHaveLength(0);
        expect(FarWoods.sites(0, 0, forest, () => null)).toHaveLength(0);
        expect(FarWoods.sites(0, 0, new Uint8Array(CN * CN).fill(5), () => 1000)).toHaveLength(0);
    });

    test('thin out to nothing at the reach', () => {
        expect(FarWoods.share(FarWoods.FULL_M)).toBe(1);
        expect(FarWoods.share(FarWoods.REACH_M)).toBe(0);
        for (let d = FarWoods.FULL_M; d < FarWoods.REACH_M; d += 50) expect(FarWoods.share(d + 50)).toBeLessThanOrEqual(FarWoods.share(d));
    });

    test('are one mesh a square, SIDES triangles to a tree, its index within 16 bits', () => {
        const sites = FarWoods.sites(0, 0, forest, () => 1000), geometry = FarWoods.geometry(sites, 0, 0);
        expect(geometry.index.count / 3).toBe(sites.length * FarWoods.SIDES);
        expect(CN * CN * (FarWoods.SIDES + 1)).toBeLessThan(65536);
        for (let i = 0; i < geometry.index.count; i++) expect(geometry.index.array[i]).toBeLessThan(geometry.attributes.position.count);
    });
});
