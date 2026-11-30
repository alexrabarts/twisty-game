// The importer's town raster (tools/world/towns.mjs) on a fixture: a block of houses inside a settlement's area is a
// core, the same block outside one a village street at most, a lone house a farmstead, a car park and a footpath in a
// core are paved, a natural lane is gravel, and a tile with nothing is not written.
import { describe, test, expect } from '@jest/globals';
import { townRaster, townFeatures, TOWN_CELL_M, TOWN_N, TOWN_LEVEL, TOWN_BIT } from '../../tools/world/towns.mjs';

const square = (x, z, w, d) => [[[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]]];
function block(x0, z0) {
    const out = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) out.push(square(x0 + i * 16, z0 + j * 16, 10, 12));
    return out;
}
const rows = {
    footprints: [...block(100, 100), ...block(350, 100), square(150, 400, 10, 12)],
    places: [square(130, 140, 120, 160)],
    areas: [square(130, 230, 20, 12)],
    paths: [[[108, 120], [108, 180]]],
    gravel: [[[300, 450], [400, 450]]],
    fountains: [[124.04, 150.01]],
    walls: [[[0, 0], [10, 0]]]
};
const at = (g, x, z) => g[Math.floor(z / TOWN_CELL_M) * TOWN_N + Math.floor(x / TOWN_CELL_M)];

describe('the town raster', () => {
    const out = townRaster(rows, [[0, 0], [5, 5]]);
    const g = out.get('0,0');

    test('a block inside a settlement\'s area is a core; the same block outside one is a village street at most', () => {
        expect(at(g, 124, 140) & 7).toBe(TOWN_LEVEL.core);
        expect(at(g, 124, 140) & TOWN_BIT.ort).toBe(TOWN_BIT.ort);
        expect(at(g, 374, 140) & 7).toBe(TOWN_LEVEL.street);
        expect(at(g, 374, 140) & TOWN_BIT.ort).toBe(0);
    });

    test('a lone house is a farmstead round its walls; open land is none', () => {
        expect(at(g, 157, 400) & 7).toBe(TOWN_LEVEL.farm);
        expect(at(g, 250, 480) & 7).toBe(TOWN_LEVEL.none);
    });

    test('a car park and a footpath in a core are paved; a natural lane is gravel', () => {
        expect(at(g, 130, 230) & TOWN_BIT.paved).toBe(TOWN_BIT.paved);
        expect(at(g, 108, 150) & 7).toBe(TOWN_LEVEL.core);
        expect(at(g, 108, 150) & TOWN_BIT.paved).toBe(TOWN_BIT.paved);
        expect(at(g, 350, 450) & TOWN_BIT.gravel).toBe(TOWN_BIT.gravel);
    });

    test('a tile with nothing is not written; the features are rounded to a decimetre', () => {
        expect(out.has('5,5')).toBe(false);
        expect(townFeatures(rows).fountains).toEqual([[124, 150]]);
    });
});
