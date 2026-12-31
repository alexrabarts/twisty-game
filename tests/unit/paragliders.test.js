// The paragliders over the slope before Interlaken (js/world/paragliders.js), over a plain hill: the land rises to the
// right of a straight road that runs west
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const LandShade = { haze: m => m };
const Paragliders = new Function('THREE', 'LandShade', `${loadScript('world/paragliders.js')}\nreturn Paragliders;`)(THREE, LandShade);
const land = (x, z) => 570 + Math.max(0, -z - 200) * 0.6;
const field = Paragliders.SITES['iseltwald-lauterbrunnen'].field;
const env = (id = 'iseltwald-lauterbrunnen') => ({
    stage: { id }, startS: 0, group: new THREE.Group(),
    data: { far: {}, farHeight: (x, z) => land(x, z + (Math.hypot(x - field.x, z - field.z) < 2500 ? 5400 : 0)) },
    route: { sample: s => ({ x: -s, z: 0, y: 566, heading: -Math.PI / 2 }) }
});
const far = { x: 1e6, y: 0, z: 1e6 };

describe('Paragliders', () => {
    test('fly on their own stage only', () => {
        expect(new Paragliders(env('andermatt-goeschenen')).group.children).toHaveLength(0);
        expect(new Paragliders(env()).group.children.length).toBeGreaterThan(12);
    });

    test('soar to the right of the road, clear of the slope, and turn away from it', () => {
        const all = new Paragliders(env());
        expect(all.soaring.length).toBeGreaterThan(8);
        for (const { path } of all.soaring) {
            for (const [x, y, z] of path.points) {
                expect(z).toBeLessThan(-150);
                expect(y - land(x, z)).toBeGreaterThan(30);
            }
            // (at either end of a beat the wing goes away from the hill, which is toward +z)
            const xs = path.points.map(p => p[0]);
            for (const end of [xs.indexOf(Math.min(...xs)), xs.indexOf(Math.max(...xs))]) {
                const n = path.points.length - 1;
                expect(path.points[(end + 2) % n][2]).toBeGreaterThan(path.points[(end - 2 + n) % n][2]);
            }
        }
    });

    test('come down to the field in one smooth line at a glide a wing can fly, and stand on the land', () => {
        const all = new Paragliders(env());
        for (const w of all.landing) {
            const { points, s, length, floor } = w.path, end = points[points.length - 1], glide = length / (points[0][1] - floor);
            expect(Math.hypot(end[0] - field.x, end[2] - field.z)).toBeLessThan(60);
            expect(end[1]).toBeCloseTo(floor, 6);
            expect(glide).toBeGreaterThan(4.5);
            expect(glide).toBeLessThan(10);
            for (let i = 1; i + 1 < points.length; i++) {
                const way = k => Math.atan2(points[k + 1][0] - points[k][0], points[k + 1][2] - points[k][2]), d = way(i) - way(i - 1);
                expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))).toBeLessThan(0.2);
            }
            expect(s).toHaveLength(points.length);
        }
        // Each lands, stays while it is watched, and goes when nobody is near
        const near = { x: field.x, y: 570, z: field.z };
        for (let t = 0; t < 420; t += 0.1) all.update(0.1, near);
        for (const w of all.landing) {
            expect(w.at).toBeGreaterThanOrEqual(w.path.length);
            expect(w.standing.visible).toBe(true);
            expect(w.group.position.y).toBeCloseTo(all.land(w.group.position.x, w.group.position.z), 6);
        }
        all.update(0.1, far);
        for (const w of all.landing) expect(w.at).toBeLessThan(0);
    });

    test('every shape has finite corners, and all of it is given back', () => {
        const all = new Paragliders(env());
        all.group.traverse(o => { if (o.geometry) for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) throw new Error(o.parent.name); });
        all.dispose();
        expect(all.made).toHaveLength(0);
    });
});
