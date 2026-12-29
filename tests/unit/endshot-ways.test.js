import { describe, test, expect } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const EndShot = new Function(`${loadScript('world/endshot.js')}\nreturn EndShot;`)();
const way = pts => EndShot.smoothWay(pts.map(([x, z]) => ({ x, z, y: 0, s: 0 })));

describe('the riders into an end stop keep out of each other\'s way', () => {
    // North along x = 0
    const straight = way([[0, 0], [0, 10], [0, 20], [0, 30]]);

    test('a parked bike the way passes clear of does not hold a rider', () => {
        expect(EndShot.touch(straight, 0, 30, 1.2, 15, 0)).toBeNull();
        expect(EndShot.reach(straight, 0, 30, 1.2, 15, EndShot.TUNING.followClearM)).not.toBeNull();
    });

    test('a parked bike that lies across the way does', () => {
        const at = EndShot.touch(straight, 0, 30, 1.2, 15, Math.PI / 2);
        expect(at).toBeGreaterThan(12);
        expect(at).toBeLessThan(15);
    });

    test('a rider gives way where the way joins that of the one before, until that one has gone by', () => {
        const side = way([[15, 14], [8, 14], [3, 14], [0.5, 16], [0, 20], [0, 30]]);
        const first = { way: straight, m: 2, parked: false }, second = { way: side, m: 0, parked: false }, state = [first, second];
        EndShot.joins(state);
        expect(first.joins).toEqual([]);
        expect(second.joins.length).toBe(1);
        const join = second.joins[0];
        expect(EndShot.giveWay(state, 1, join.m - EndShot.TUNING.joinGapM)).toBe(0);
        first.m = join.at + EndShot.TUNING.joinGapM + 0.1;
        expect(EndShot.giveWay(state, 1, join.m - EndShot.TUNING.joinGapM)).toBe(Infinity);
    });
});
