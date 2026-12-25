// The distant villages (js/world/farvillages.js). Held here: each house stands on the land it is given, with its foot in
// it and its walls on the mapped footprint; a house the scenery would not draw near by is not shown far off; every
// house is in one tile's block; every triangle carries its house's middle, which is what folds it away near the bike
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { WorldData } = new Function(`${loadScript('world/data.js')}\nreturn { WorldData };`)();
const FarVillages = new Function('THREE', 'WorldData', 'Scenery', `${loadScript('world/farvillages.js')}\nreturn FarVillages;`)(THREE, WorldData, { KIND_WALL: 4, BUILDING_REACH_M: 450 });
const house = (x, z, more = {}) => ({ x, z, w: 8, d: 12, h: 7, heading: 0.4, kind: 0, ...more });

describe('distant villages', () => {
    test('walls, and houses on land too steep for them, are left out', () => {
        expect(FarVillages.stands(house(0, 0))).toBe(true);
        expect(FarVillages.stands(house(0, 0, { kind: 4 }))).toBe(false);
        expect(FarVillages.stands(house(0, 0, { access: { why: 'not drawn: its land rises more than the footing takes' } }))).toBe(false);
        expect(FarVillages.stands(house(0, 0, { access: { why: "not drawn: its middle stands on a road's own ground" } }))).toBe(true);
    });

    test('every house is in the block of its own tile', () => {
        const tiles = FarVillages.byTile([house(10, 10), house(-10, 10), house(500, 511), house(513, 10)]);
        expect([...tiles].map(([k, l]) => [k, l.length]).sort()).toEqual([['-1,0', 1], ['0,0', 2], ['1,0', 1]]);
    });

    test('a house stands in the land, on its footprint, and names its middle on every corner', () => {
        const g = FarVillages.geometry([house(600, 100)], 512, 0, () => 50);
        const n = g.positions.length / 3;
        expect(n % 3).toBe(0);
        expect(g.colors).toHaveLength(n * 3);
        expect(g.mids).toHaveLength(n * 2);
        let low = Infinity, high = -Infinity, reach = 0;
        for (let v = 0; v < n; v++) {
            expect([g.mids[v * 2], g.mids[v * 2 + 1]]).toEqual([88, 100]);
            low = Math.min(low, g.positions[v * 3 + 1]); high = Math.max(high, g.positions[v * 3 + 1]);
            reach = Math.max(reach, Math.hypot(g.positions[v * 3] - 88, g.positions[v * 3 + 2] - 100));
        }
        expect(low).toBeCloseTo(47, 5);
        expect(high).toBeGreaterThan(57);
        expect(high).toBeLessThan(61);
        expect(reach).toBeLessThan(Math.hypot(4.5, 6.5) + 0.01);
    });

    test('no land known, no house', () => {
        expect(FarVillages.geometry([house(0, 0)], 0, 0, () => null)).toBeNull();
    });

    test('marks its colours as linear, so the renderer does not darken a white village a second time', () => {
        const blocks = new Map(), group = new THREE.Group();
        const env = { ground: { tileHeight: () => 50 }, data: { farHeight: () => 50 }, scenery: { leftOut: null } };
        // (its material is a shader patched on the land's, no part of this)
        const own = FarVillages.material;
        FarVillages.material = () => new THREE.MeshLambertMaterial();
        FarVillages.build({ env, blocks, group }, { key: '1,0', list: [house(600, 100)], tx: 1, tz: 0, land: 'far' });
        FarVillages.material = own;
        expect(group.children).toHaveLength(1);
        expect(group.children[0].geometry.userData.linearColors).toBe(true);
    });
});
