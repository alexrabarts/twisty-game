import { describe, test, expect } from '@jest/globals';
import { cutBack, missingOf } from '../../tools/world/infill.mjs';
import { roadBands, boxesOverlap, CLOSE_M } from '../../tools/world/buildings.mjs';
import { loadGame } from '../helpers/load-game.js';

const { Scenery } = loadGame();
// A road 10 m wide along z
const road = roadBands([{ id: 0, x: [0, 0, 0], z: [-100, 0, 100], width: [10, 10, 10] }]);
const house = (x, z, extra = {}) => ({ x, z, w: 10, d: 14, heading: 0, h: 8, kind: 1, ...extra });

describe('a mapped building the import left out', () => {
    test('is cut back on the side of the road, and its far wall stays', () => {
        const b = cutBack(house(9, 0), road);
        expect(road.clearance(b).gap).toBeGreaterThanOrEqual(CLOSE_M);
        expect(b.x + b.w / 2).toBeCloseTo(14, 6);
        expect(b.d).toBe(14);
    });

    test('is cut back at an angle too', () => {
        for (const heading of [0.3, 0.8, 1.2]) expect(road.clearance(cutBack(house(11, 0, { heading }), road)).gap).toBeGreaterThanOrEqual(CLOSE_M);
    });

    test('is left out where the road takes the most of it', () => {
        expect(cutBack(house(0, 0), road)).toBeNull();
    });

    test('comes in once, and one the folder has (moved by the import) does not', () => {
        const survey = [house(9, 0), house(9, 40)], own = [house(12, 40)];
        const { added } = missingOf(survey, own, road);
        expect(added).toHaveLength(1);
        expect(added[0].z).toBe(0);
    });

    test('takes in its annex, and is cut back from a neighbour', () => {
        const annex = house(12, 4, { w: 4, d: 4 }), neighbour = house(11, 12);
        const { added, joined } = missingOf([house(11, 0), annex, neighbour], [annex, neighbour], road);
        expect([...joined]).toEqual([annex]);
        expect(added).toHaveLength(1);
        const slim = b => ({ ...b, w: b.w - 0.9, d: b.d - 0.9 });
        expect(boxesOverlap(slim(added[0]), slim(neighbour))).toBe(false);
    });
});

describe('a mapped building longer than the modelled houses', () => {
    test('is a row of houses that fills its plot', () => {
        const row = Scenery.rowOf(house(50, 0, { w: 12, d: 42, heading: 0.5 }));
        expect(row).toHaveLength(2);
        expect(row.reduce((sum, b) => sum + b.w * b.d, 0)).toBeCloseTo(12 * 42, 6);
        expect(row.reduce((sum, b) => sum + b.x, 0) / 2).toBeCloseTo(50, 6);
    });

    test('has its way at one door only', () => {
        const access = { door: { x: 50, z: 25, facing: 0 } };
        const row = Scenery.rowOf(house(50, 0, { w: 12, d: 42, access }));
        expect(row.filter(b => b.access === access)).toHaveLength(1);
    });

    test('a house, a shed and a chapel stay one; the box round a churchyard is no block', () => {
        for (const b of [house(50, 0), house(50, 0, { kind: 3, d: 40 }), house(50, 0, { kind: 2, d: 40 }), house(50, 0, { kind: 4, w: 2, d: 40 })]) expect(Scenery.rowOf(b)).toEqual([b]);
        expect(Scenery.rowOf(house(50, 0, { kind: 4, w: 38, d: 47 }))).toEqual([]);
    });
});
