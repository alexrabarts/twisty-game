/**
 * The test track of the car to drive (js/world/testtrack.js): its surface is the one drawn, every slider has a number of the
 * car to move, and what is moved there is gone with the track
 */
import { describe, test, expect, beforeEach } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { realThree as makeThree } from '../helpers/load-game.js';

const read = name => readFileSync(new URL(`../../js/world/${name}.js`, import.meta.url), 'utf8');
const realThree = makeThree();
const { CarPhysics, TestTrack } = new Function('THREE', `${read('cartumble')}\n${read('drivecar')}\n${read('testtrack')}\nreturn { CarPhysics, TestTrack };`)(realThree);
const track = () => new TestTrack({ x: 40, y: 700, z: -90, yaw: 0.7 });

describe('the test track', () => {
    beforeEach(() => localStorage.clear());

    test('the drawn banks are where the car finds them', () => {
        const t = track(), scene = new realThree.Scene();
        t.build(scene);
        scene.updateMatrixWorld(true);
        const ray = new realThree.Raycaster(), down = new realThree.Vector3(0, -1, 0);
        for (const bank of t.banks) for (const on of [131, 134, 138, 145, 160]) {
            const [x, z] = t.world(bank.across + 2, on);
            ray.set(new realThree.Vector3(x, 720, z), down);
            expect(Math.abs(ray.intersectObject(t.group, true)[0].point.y - t.height(x, z))).toBeLessThan(0.03);
        }
        t.close();
        expect(scene.children).toHaveLength(0);
    });

    test('a slider changes the car on the track, is kept, and the car of the road is as it was', () => {
        const usual = JSON.stringify(CarPhysics.SPEC);
        let t = track();
        t.tune();
        for (const [name, path, least, most] of TestTrack.DIALS) {
            const now = TestTrack.read(CarPhysics.SPEC, path);
            expect({ name, in: now >= least && now <= most }).toEqual({ name, in: true });
        }
        expect(t.changes()).toEqual({});
        TestTrack.write(t.spec, 'drift.most', 0.8);
        expect(CarPhysics.SPEC.drift.most).toBe(0.8);
        t.keep();
        t.close();
        expect(JSON.stringify(CarPhysics.SPEC)).toBe(usual);
        t = track();
        t.tune();
        expect(t.changes()).toEqual({ 'drift.most': 0.8 });
        t.close();
    });

    test('another car on the track is tuned by itself', () => {
        const usual = CarPhysics.specOf('tiny'), t = track();
        t.tune('tiny');
        expect(CarPhysics.specOf('tiny').kg).toBe(600);
        TestTrack.write(t.spec, 'drift.most', 0.8);
        t.keep();
        expect(CarPhysics.specOf('tiny').drift.most).toBe(0.8);
        expect(CarPhysics.SPEC.drift.most).not.toBe(0.8);
        t.close();
        expect(CarPhysics.specOf('tiny')).toBe(usual);
        const coupe = track();
        coupe.tune();
        expect(coupe.changes()).toEqual({});
        coupe.close();
    });
});
