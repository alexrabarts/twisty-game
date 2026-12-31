/**
 * @jest-environment node
 */
// The airfield at Unterbach and its jet (js/world/airbase.js): the runway holds what grows off it, and the flight lifts off
// ahead of the rider, crosses the road twice, the second time low and close ahead, and never meets the land.
import { describe, test, expect } from '@jest/globals';
import { realThree, loadScript } from '../helpers/load-game.js';

const THREE = realThree();
const LandShade = { haze: m => m, noise: () => 0.5 }, WorldData = { TILE_M: 512 };
const Airbase = new Function('THREE', 'LandShade', 'WorldData', 'SceneAssets', `${loadScript('world/airbase.js')}\nreturn Airbase;`)(THREE, LandShade, WorldData, undefined);
// Flat land with the hill that stands north of the road
const height = (x, z) => 575 + (base ? Math.max(0, -base.across(x, z) - 460) * 0.55 : 0);
let base = null;
const env = (id = 'innertkirchen-iseltwald') => ({ stage: { id }, data: { farHeight: height }, ground: { tileHeight: height } });
base = new Airbase(env());

describe('Airbase', () => {
    test('is on its own leg alone, and covers its runway', () => {
        expect(new Airbase(env('andermatt-goeschenen')).site).toBeNull();
        const [x, z] = base.place(1000, 0), [ax, az] = base.place(1000, 60);
        expect(Airbase.covers(x, z)).toBe(true);
        expect(Airbase.covers(ax, az)).toBe(false);
        for (let i = 0; i < 40; i++) base.lay();
        const triangles = base.group.children.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count / 3, 0);
        expect(triangles).toBeGreaterThan(500);
        // (every face looks up)
        for (const mesh of base.group.children) { const n = mesh.geometry.attributes.normal; for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.5); }
    });

    test.each([10, 25, 40])('flies for a rider at %d m/s', speed => {
        const row = base.stand(), dt = Airbase.STEP_S, start = base.site.stand + base.lead(speed);
        let lift = null, crossed = 0, was = 0, pass = null, least = Infinity;
        for (let t = 0; t < Airbase.FLY_S; t += dt) {
            const a = start - speed * t, [x, z] = base.place(a, -350);
            base.step(row, dt, { x, z, vx: -base.u[0] * speed, vz: -base.u[1] * speed });
            const ahead = a - base.along(row.x, row.z), side = base.across(row.x, row.z) + 350;
            if (lift === null && row.air > 0) lift = ahead;
            if (row.air > 4) least = Math.min(least, row.y - height(row.x, row.z));
            if (row.air && was > 0 && side <= 0) { crossed++; if (crossed === 2) pass = { ahead, high: row.y - 575 }; }
            was = side;
        }
        expect(lift).toBeGreaterThan(30);
        expect(lift).toBeLessThan(110);
        expect(crossed).toBeGreaterThanOrEqual(2);
        expect(pass.ahead).toBeGreaterThan(40);
        expect(pass.ahead).toBeLessThan(260);
        expect(pass.high).toBeGreaterThan(30);
        expect(pass.high).toBeLessThan(110);
        expect(least).toBeGreaterThan(25);
        expect(row.leg).toBe('away');
    });

    test.each([5, 12, 20, 32, 45])('starts for a rider who comes at %d m/s', speed => {
        const one = new Airbase(env('innertkirchen-iseltwald'));
        let went = false;
        one.lay = () => {};
        // (its model is not loaded here: what it has to be moved and shown by)
        const thing = () => ({ position: { set() {} }, rotation: { set() {} }, scale: { set() {}, setScalar() {} }, color: { setScalar() {} }, children: [] });
        one.jet = thing(); one.near = thing(); one.far = thing(); one.gear = thing(); one.flames = thing(); one.vapour = thing(); one.mist = thing();
        for (let a = one.site.stand + 700; a > one.site.stand - 400 && !went; a -= speed / 60) {
            const [x, z] = one.place(a, -350);
            one.update(1 / 60, { position: { x, y: 575, z }, speed, yawAngle: 0 }, { x, y: 578, z });
            went = one.state === 'going';
        }
        expect(went).toBe(true);
    });
});
