/**
 * @jest-environment node
 */
// A big jump as a film shows it (js/jumpcine.js): which flights are one, the world's pace, and the way back to the
// chase camera before the landing.
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { JumpCine, CineView } = new Function('THREE', 'module', `${loadScript('cineview.js')}\n${loadScript('jumpcine.js')}\nreturn { JumpCine, CineView };`)(THREE, undefined);
const T = JumpCine.TUNING;
const flat = () => 0, open = { ground: flat, clear: () => true };
const bike = (up, y = 0.2) => ({ position: { x: 0, y, z: 0 }, yawAngle: 0, speed: 20, jumpVelocityY: up, isJumping: true, crashed: false });

// The flight by the world's own clock, which the scene slows
function ride(v, cine, dt = 1 / 60) {
    let wall = 0, slowest = 1, landedAt = null;
    while (!cine.done && wall < 20) {
        const step = dt * cine.rate;
        if (v.isJumping) {
            v.jumpVelocityY -= 9.81 * step;
            v.position.y += v.jumpVelocityY * step;
            v.position.z += v.speed * step;
            if (v.position.y <= 0) { v.position.y = 0; v.isJumping = false; landedAt = { wall, rate: cine.rate, w: cine.w }; }
        }
        cine.step(dt, v);
        slowest = Math.min(slowest, cine.rate);
        wall += dt;
    }
    return { wall, slowest, landedAt };
}

describe('a big jump in slow motion', () => {
    test('is judged by the height over the ground, and by what is left of the flight', () => {
        expect(JumpCine.begin(bike(3), open)).toBeNull();
        expect(JumpCine.begin(bike(6), open)).toBeInstanceOf(JumpCine);
        // (level flight off an edge: the ground falls away under it)
        expect(JumpCine.begin(bike(0), { ...open, ground: (x, z) => (z > 2 ? -4 : 0) })).toBeInstanceOf(JumpCine);
        expect(JumpCine.begin(bike(-12, 2), open)).toBeNull();
    });

    test('a mountain bicycle has one only for a great jump, and not soon after another', () => {
        const trail = up => ({ ...bike(up), pedals: { roams: true } }), film = (v, since) => JumpCine.begin(v, { ...open, bigM: JumpCine.bigFor(v, since) });
        expect(film(bike(6))).toBeInstanceOf(JumpCine);
        expect(film(bike(6), 1)).toBeInstanceOf(JumpCine);
        expect(film(trail(6))).toBeNull();
        expect(film(trail(10))).toBeInstanceOf(JumpCine);
        expect(film(trail(10), T.TRAIL_REST_S - 1)).toBeNull();
        expect(film(trail(10), T.TRAIL_REST_S + 1)).toBeInstanceOf(JumpCine);
    });

    test('lasts longer to see, and is at full speed again as the wheels come down', () => {
        for (const up of [5.5, 7, 10]) {
            const v = bike(up), cine = JumpCine.begin(v, open), out = ride(v, cine);
            expect(out.slowest).toBeLessThanOrEqual(T.FASTEST + 0.02);
            expect(out.slowest).toBeGreaterThanOrEqual(T.SLOWEST - 0.02);
            expect(out.landedAt.wall).toBeGreaterThan(1.3 * cine.flight.s);
            expect(out.landedAt.rate).toBeGreaterThan(0.7);
            expect(cine.done).toBe(true);
            expect(cine.rate).toBe(1);
        }
    });

    test('stops at once on a crash', () => {
        const v = bike(7), cine = JumpCine.begin(v, open);
        for (let i = 0; i < 30; i++) cine.step(1 / 60, v);
        expect(cine.rate).toBeLessThan(0.5);
        v.crashed = true;
        cine.step(1 / 60, v);
        expect(cine.rate).toBe(1);
        expect(cine.down).toBe(true);
    });

    test('takes a side where neither is clear too (CineView sees to the view), its eye over the ground', () => {
        expect(JumpCine.begin(bike(7), { ...open, clear: () => false }).side).not.toBe(0);
        const slope = x => Math.max(0, x) * 0.8, v = bike(7), cine = JumpCine.begin(v, { ground: slope, clear: () => true });
        for (const u of [0, 0.5, 1]) {
            const eye = cine.eyeAt(v, cine.side, u);
            expect(eye.y).toBeGreaterThanOrEqual(slope(eye.x) + T.OVER_GROUND_M - 1e-9);
        }
        // (the side the ground falls away on)
        expect(cine.eyeAt(v, cine.side, 0.5).x).toBeLessThan(0);
    });
});

// The share of the picture's half width and half height a place is at, and whether it is in front
const seen = (camera, at) => {
    const p = new THREE.Vector3(at.x, at.y, at.z).applyMatrix4(camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
    const t = Math.tan(camera.fov * Math.PI / 360);
    return { front: p.z < 0, x: Math.abs(p.x / -p.z) / (t * camera.aspect), y: Math.abs(p.y / -p.z) / t };
};
const chase = v => {
    const camera = new THREE.Object3D();
    Object.assign(camera, { isCamera: true, fov: 70, aspect: 16 / 9, updateProjectionMatrix() {}, matrixWorldInverse: new THREE.Matrix4() });
    camera.position.set(v.position.x, v.position.y + 3, v.position.z - 8);
    camera.lookAt(v.position.x, v.position.y + 1, v.position.z);
    camera.updateMatrixWorld();
    return camera;
};

describe('the picture of a jump', () => {
    test('holds the bike and the place it took off from through the whole flight', () => {
        const v = { ...bike(9), airTime: 0.1 };
        v.position.z = 2;
        const cine = JumpCine.begin(v, open);
        let read = 0;
        while (v.isJumping && !cine.down) {
            const step = cine.rate / 60;
            v.jumpVelocityY -= 9.81 * step;
            v.position.y += v.jumpVelocityY * step;
            v.position.z += v.speed * step;
            cine.step(1 / 60, v);
            const camera = chase(v);
            cine.place(camera, v);
            camera.updateMatrixWorld();
            if (cine.w < 1) continue;
            read++;
            for (const at of [{ ...v.position, y: v.position.y + 0.6 }, cine.off]) {
                const s = seen(camera, at);
                expect(s.front).toBe(true);
                expect(s.x).toBeLessThan(0.95);
                expect(s.y).toBeLessThan(0.8);
            }
            // (the owner: "keep the camera centered on the rider")
            const rider = seen(camera, { ...v.position, y: v.position.y + 0.6 });
            expect(Math.max(rider.x, rider.y)).toBeLessThan(0.02);
        }
        expect(read).toBeGreaterThan(30);
        expect(v.position.z).toBeGreaterThan(20);
    });
});

describe('the rider always in the picture', () => {
    const home = { x: 0, y: 1, z: 0 };
    const film = (world, eye, frames = 90) => {
        const keeper = new CineView(world);
        let camera;
        for (let i = 0; i < frames; i++) {
            camera = chase({ position: { x: 0, y: 0, z: 0 } });
            camera.position.set(eye.x, eye.y, eye.z);
            camera.lookAt(0, 1, 0);
            camera.updateMatrixWorld();
            keeper.keep(camera, home, home, 1, 1 / 60);
        }
        return camera;
    };

    test('a clear view is left as the shot has it', () => {
        const camera = film({ inside: () => false, shut: () => false }, { x: 8, y: 2, z: 0 });
        expect(camera.position.x).toBeCloseTo(8, 5);
        expect(camera.position.y).toBeCloseTo(2, 5);
    });

    test('goes up until it sees over what stands in the way', () => {
        // (a wall 5 m high, 4 m off)
        const shut = (a, b) => (a.x - 4) * (b.x - 4) <= 0 && (a.y + b.y) / 2 < 5;
        const camera = film({ inside: () => false, shut }, { x: 10, y: 2, z: 0 }), p = camera.position;
        const over = home.y + (p.y - home.y) * 4 / p.x;
        expect(over).toBeGreaterThan(4.9);
        expect(seen(camera, home).y).toBeLessThan(0.62);
    });

    test('stays in a tunnel: along it where the side has no room, and under its roof', () => {
        // (a tunnel along z, 8 m wide and 5 m high)
        const shut = (a, b) => Math.abs(b.x) > 3.6 || b.y > 4.6 || b.y < 0.3;
        const camera = film({ inside: () => true, shut }, { x: 9, y: 4, z: 0 }), p = camera.position;
        expect(Math.abs(p.x)).toBeLessThan(3.6);
        expect(p.y).toBeLessThan(4.6);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(4);
        expect(seen(camera, home).front).toBe(true);
    });

    test('turns to the rider when the shot looks somewhere else', () => {
        const camera = chase({ position: { x: 0, y: 0, z: 0 } }), away = { x: 40, y: 1, z: 0 };
        camera.position.set(0, 2, -10);
        camera.lookAt(away.x, away.y, away.z);
        camera.updateMatrixWorld();
        new CineView({ inside: () => false, shut: () => false }).keep(camera, home, away, 1, 1 / 60);
        expect(seen(camera, home).front).toBe(true);
        expect(seen(camera, home).x).toBeLessThan(0.83);
    });
});
