/** @jest-environment node */
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldAccess, WorldRail } = loadGame(undefined, []);

// A straight narrow track along x at height 10, and one way laid over it or beside it
const rail = () => {
    const x = Array.from({ length: 21 }, (_, i) => i * 5 - 50);
    return new WorldRail({ pieces: [{ id: 0, gauge: 'narrow', x, z: x.map(() => 0), y: x.map(() => 10), f: x.map(() => 0) }], routes: [], stations: [], sheds: [] });
};
const way = (x, z, y) => {
    const delta = vs => vs.map((v, i) => Math.round(v * 100) - (i ? Math.round(vs[i - 1] * 100) : 0));
    return new WorldAccess(WorldAccess.decode({ kinds: { drive: { width: 3, surface: 'asphalt' } }, buildings: [], paths: [{ id: 0, kind: 'drive', x: delta(x), z: delta(z), y: delta(y) }] }));
};
const steps = Array.from({ length: 31 }, (_, i) => i * 2 - 30);

describe('a way to a building where it meets the railway', () => {
    test('one that crosses the track comes up to just under the rails\' heads and goes back to its own height', () => {
        const access = way(steps.map(() => 1), steps, steps.map(() => 9.7));
        expect(access.meetRail(rail())).toEqual([{ id: 0, crosses: true }]);
        const p = access.paths[0], drawn = i => p.y[i] + WorldAccess.LIFT_M;
        for (let i = 0; i < p.n; i++) {
            if (Math.abs(p.z[i]) < 2.4) {
                expect(drawn(i)).toBeLessThan(10);
                expect(drawn(i)).toBeGreaterThan(9.95);
            }
            if (Math.abs(p.z[i]) > 14) expect(p.y[i]).toBeCloseTo(9.7, 5);
            if (i) expect(Math.abs(p.y[i] - p.y[i - 1])).toBeLessThan(0.12);
        }
    });

    test('one that only brushes the bed goes in under its ballast', () => {
        const access = way(steps, steps.map(() => 3.2), steps.map(() => 10.1));
        expect(access.meetRail(rail())).toEqual([{ id: 0, crosses: false }]);
        expect(Math.max(...access.paths[0].y)).toBeLessThan(10 + WorldRail.SECTION.narrow.ballastY);
    });

    test('one that passes under or over the line, or far from it, keeps its height', () => {
        for (const [z, y] of [[steps, 6], [steps.map(() => 9), 10]]) {
            const access = way(z === steps ? steps.map(() => 1) : steps, z, steps.map(() => y));
            expect(access.meetRail(rail())).toEqual([]);
            expect([...access.paths[0].y].every(v => v === y)).toBe(true);
        }
    });
});
