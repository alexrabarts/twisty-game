// The cut-away shots of a leg's end (js/world/moments.js): each leg has its one or two, and what a shot moves is back
// where it was once the shot or the scene ends
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';
import { ALL_STAGES } from '../helpers/world-stages.js';

const THREE = realThree();
const EndShot = { vfovOf: (hfov, aspect, most) => Math.min(most, hfov / aspect), faceShare: () => 1 };
const StopScene = { VISOR_UP: 1.1, facesNear: () => [], hang: (bike) => { bike.hung = (bike.hung || 0) + 1; } };
const WorldSights = new Function('THREE', loadScript('world/sights.js') + '\nreturn WorldSights;')(THREE);
const Moments = new Function('THREE', 'EndShot', 'StopScene', 'WorldSights', loadScript('world/moments.js') + '\nreturn Moments;')(THREE, EndShot, StopScene, WorldSights);

// A rider as the bikes' models give one: a body with a root and a reach for each limb
function rider(x, player = false) {
    const group = new THREE.Group(), body = new THREE.Group(), helmet = new THREE.Group(), visor = new THREE.Object3D();
    group.position.set(x, 0, 0);
    body.position.set(0.75, 0.4, -0.15);
    group.add(body);
    body.add(helmet);
    helmet.add(visor);
    const limb = (side, y, reach) => { const l = { root: new THREE.Vector3(0.15 * side, y, 0), reach, end: null, place(p) { l.end = p.clone(); }, at: () => (l.end || l.root).clone(), rest() {} }; return l; };
    const bike = { group, bikeGroup: group, rider: body, helmet, visor, riderSpec: { torsoLean: 0.2 }, legs: { '-1': limb(-1, 0.5, 0.8), 1: limb(1, 0.5, 0.8) }, arms: { '-1': limb(-1, 1, 0.6), 1: limb(1, 1, 0.6) } };
    return { bike, player, stood: true, slot: { x, z: 0, heading: 0 } };
}

function set(id, extra = {}) {
    const riders = [rider(0, true), rider(3), rider(6)];
    const scene = { riders, playerIndex: 0, aspect: 16 / 9, hold: { eye: { x: 0, y: 3, z: 12 }, yaw: 0, pitch: 0, hfov: 70 } };
    const env = { config: { id }, ground: { groundY: () => 0 }, cameraFaces: () => null, stopAreas: [], ...extra };
    const group = new THREE.Group();
    return { riders, scene, env, group, moments: new Moments(scene, env, group) };
}

const pose = r => [...r.bike.rider.position.toArray(), ...r.bike.rider.quaternion.toArray(), r.bike.visor.rotation.x];
const run = (moments, most = 20) => { const cams = []; for (let t = 0; t < most; t += 1 / 60) { const cam = moments.step(1 / 60); if (!cam) break; cams.push(cam); } return cams; };

// (a leg told in shots has no moments: tests/unit/stopfilm.test.js)
const FILMS = new Function(loadScript('world/stopfilm.js') + '\nreturn StopFilm.LIST;')();

describe('the moments', () => {
    test('every leg has one or two, short enough to wait for', () => {
        for (const id of ALL_STAGES) {
            if (FILMS[id]) { expect(Moments.LIST[id]).toBeUndefined(); continue; }
            const list = Moments.LIST[id];
            expect([id, Array.isArray(list) && list.length >= 1 && list.length <= 2]).toEqual([id, true]);
            expect(list.reduce((n, shot) => n + shot.s, 0)).toBeLessThanOrEqual(9);
            for (const shot of list) if (shot.kind === 'site') expect(WorldSights.SITES[shot.site]).toBeDefined();
        }
    });

    for (const id of ['gotthard-north', 'goeschenen-susten', 'grimsel-furka', 'furka-hospental', 'guttannen-grimsel', 'susten-gadmen']) {
        test(`${id}: the shots run their time, the eye over the ground, and leave every rider where it stood`, () => {
            const { riders, group, moments } = set(id);
            const before = riders.map(pose), cams = run(moments);
            const seconds = Moments.LIST[id].reduce((n, shot) => n + shot.s, 0);
            expect(cams.length / 60).toBeGreaterThan(seconds - 0.2);
            expect(cams.length / 60).toBeLessThan(seconds + 0.2);
            for (const cam of cams) {
                expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch, cam.fov].every(Number.isFinite)).toBe(true);
                expect(cam.eye.y).toBeGreaterThan(0.3);
            }
            riders.map(pose).forEach((now, k) => now.forEach((value, i) => expect(value).toBeCloseTo(before[k][i], 9)));
            expect(group.children).toHaveLength(0);
        });
    }

    test('a skip in the middle of a shot puts everything back and shows no more', () => {
        const { riders, group, moments } = set('furka-hospental');
        const before = riders.map(pose);
        for (let i = 0; i < 60; i++) moments.step(1 / 60);
        expect(group.children.length).toBeGreaterThan(0);
        moments.end();
        expect(moments.step(1 / 60)).toBe(null);
        expect(group.children).toHaveLength(0);
        riders.map(pose).forEach((now, k) => now.forEach((value, i) => expect(value).toBeCloseTo(before[k][i], 9)));
    });

    test('a shot with no clear place is left out, and the scene goes on to its card', () => {
        const { moments } = set('gotthard-north', { scenery: { props: { at: () => ({ label: 'wall' }) } }, pavedAt: () => true });
        expect(moments.step(1 / 60)).toBe(null);
        expect(moments.done).toBe(true);
    });

    test('the helicopter does not fly into a hillside: the camera turns to open land', () => {
        // (a steep hill to the north, -z, where the held view looks)
        const { moments } = set('furka-hospental', { ground: { groundY: (x, z) => (z < -14 ? 60 : 0) } });
        const cam = moments.step(1 / 60);
        expect(cam).not.toBe(null);
        expect(Math.cos(cam.yaw)).toBeLessThan(0.75);
    });

    test('a rider drinks with the helmet off, and has it on again after', () => {
        const Bare = new Function('THREE', 'EndShot', 'StopScene', 'WorldSights', 'RiderDetail', loadScript('world/moments.js') + '\nreturn Moments;')(THREE, EndShot, StopScene, WorldSights, { head: () => new THREE.Group() });
        const { bike } = rider(0);
        // (the clothes carry a stripe of the helmet's: one triangle at the head, one at the chest)
        const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.1, 0, 0.02, 0.1, 0, 0, 0.12, 0, 0, -0.6, 0, 0.1, -0.6, 0, 0, -0.5, 0], 3));
        const clothes = new THREE.Mesh(g), worn = [...bike.helmet.children];
        bike.rider.add(clothes);
        const on = Bare.bare(bike, 1);
        expect(bike.helmet.children).toHaveLength(1);
        expect(bike.helmet.children).not.toContain(bike.visor);
        expect([...clothes.geometry.index.array]).toEqual([3, 4, 5]);
        on();
        expect(bike.helmet.children).toEqual(worn);
        expect(clothes.geometry).toBe(g);
    });
});
