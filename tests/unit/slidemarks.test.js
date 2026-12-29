// The marks of a slide (js/slidemarks.js): what is soft underfoot, and a trail that follows what touches, ends when it lets go,
// and never grows past the room there is.
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const SlideMarks = new Function('THREE', 'module', `${loadScript('slidemarks.js')}\nreturn SlideMarks;`)(THREE, undefined);
// A straight ride along z, 8 m wide, with a side road at x 20 to 26
const env = {
    isWorld: true,
    route: { points: [{}, {}], nearestSegment: (x, z, from, to, out) => Object.assign(out, { distance: Math.abs(x), width: 8 }) },
    ground: { sideRoadY: x => (x > 20 && x < 26 ? 5 : null), groundY: () => 5 }
};
const drag = (marks, x, from, to, by = 0.3, what = 'metal') => { for (let z = from; z <= to; z += by) { marks.t += 1 / 60; marks.touch('a', x, 5, z, what); } };

describe('the marks of a slide', () => {
    test('a road is hard, a side road too, and the grass between them soft', () => {
        expect([0, 3.9, 10, 23, 30].map(x => SlideMarks.softAt(env, x, 0))).toEqual([false, false, true, false, true]);
        expect(SlideMarks.softAt({ ...env, pavedAt: () => true }, 10, 0)).toBe(false);
        expect(SlideMarks.softAt({ ...env, isWorld: false }, 10, 0)).toBe(false);
    });

    test('a trail runs along what touches, faces up, and is brown in the grass', () => {
        const marks = new SlideMarks(env);
        drag(marks, 1, 0, 9);
        expect(marks.count).toBeGreaterThan(25);
        const p = marks.position, i = marks.mesh.geometry.index.array, at = k => new THREE.Vector3(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        for (let t = 0; t < 4; t++) {
            const [a, b, c] = [i[12 + t * 3], i[13 + t * 3], i[14 + t * 3]].map(at);
            expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
        }
        const road = marks.colour.slice(24, 27);
        const grass = new SlideMarks(env);
        drag(grass, 12, 0, 9);
        expect(grass.colour[24] / grass.colour[26]).toBeGreaterThan(2);
        expect(road[0] / road[2]).toBeLessThan(1.3);
    });

    test('off the ground for a moment, a trail ends; a jump is no trail', () => {
        const marks = new SlideMarks(env);
        drag(marks, 1, 0, 3);
        const n = marks.count;
        marks.t += 0.5;
        marks.touch('a', 1, 5, 4, 'metal');
        expect(marks.count).toBe(n);
        marks.t += 1 / 60;
        marks.touch('a', 1, 5, 30, 'metal');
        expect(marks.count).toBe(n);
    });

    test('the oldest give their room, and every number is one', () => {
        const marks = new SlideMarks(env);
        drag(marks, 1, 0, SlideMarks.MOST * 0.3 + 50);
        expect(marks.count).toBe(SlideMarks.MOST);
        expect(marks.position.every(Number.isFinite)).toBe(true);
        marks.clear();
        expect(marks.count).toBe(0);
    });
});
