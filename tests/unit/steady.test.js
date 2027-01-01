// Smoothing over time (js/steady.js): the camera is put back as it was after the scene is drawn, and a place on a thing that
// moves by itself is looked for where it was a frame ago
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const { THREE } = loadGame(undefined, []);
const { Steady } = new Function('THREE', 'GFX_AO_ON', 'Graphics', 'Traffic', `${loadScript('steady.js')}\nreturn { Steady };`)(THREE, '', { glView: c => c.projectionMatrix.clone() }, { KINDS: {}, sizeOf: () => ({ width: 1.8, length: 4.4 }) });
const make = () => new Steady((fragmentShader, uniforms) => ({ uniforms, dispose() {} }));

describe('frames joined over time', () => {
    test('the camera is moved by less than a pixel for the scene and put back', () => {
        const steady = make(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000), was = [...camera.projectionMatrix.elements];
        const places = new Set();
        for (let i = 0; i < 8; i++) {
            steady.before(camera, 1600, 1000, true);
            const e = camera.projectionMatrix.elements;
            expect(Math.abs(e[8] * 800)).toBeLessThanOrEqual(0.5);
            expect(Math.abs(e[9] * 500)).toBeLessThanOrEqual(0.5);
            places.add(`${e[8]},${e[9]}`);
            steady.after(camera);
            expect(camera.projectionMatrix.elements).toEqual(was);
        }
        expect(places.size).toBe(8);
    });

    test('a point on a moving bike goes by the bike, 50 km from the origin', () => {
        const steady = make(), bike = new THREE.Group(), movers = [{ object: bike, half: [0.75, 1.15, 1.35], up: 1.1 }];
        const local = new THREE.Vector3(0.3, 1.2, -0.4);
        bike.position.set(-50000, 560, -5000);
        bike.rotation.y = 0.4;
        bike.updateMatrixWorld(true);
        expect(steady.bodies(movers, new THREE.Vector3(-50003, 562, -5003))).toBe(0);
        const before = bike.localToWorld(local.clone());
        bike.position.x += 0.4;
        bike.rotation.set(0, 0.45, 0.1);
        bike.updateMatrixWorld(true);
        const eye = new THREE.Vector3(-50002.6, 562, -5003), now = bike.localToWorld(local.clone()).sub(eye);
        expect(steady.bodies(movers, eye)).toBe(1);
        const rows = steady.material.uniforms.uBody.value, p = new THREE.Vector4(now.x, now.y, now.z, 1);
        for (let i = 0; i < 3; i++) expect(Math.abs(rows[i].dot(p))).toBeLessThan(1);
        const from = [3, 4, 5].map(i => rows[i].dot(p)), want = before.clone().sub(eye).toArray();
        for (let i = 0; i < 3; i++) expect(from[i]).toBeCloseTo(want[i], 4);
    });
});
