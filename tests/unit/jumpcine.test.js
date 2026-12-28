/**
 * @jest-environment node
 */
// A big jump as a film shows it (js/jumpcine.js): which flights are one, the world's pace, and the way back to the
// chase camera before the landing.
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const { JumpCine } = new Function('THREE', 'module', `${loadScript('jumpcine.js')}\nreturn { JumpCine };`)(realThree(), undefined);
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

    test('keeps the chase camera where neither side is clear, and its eye over the ground where one is', () => {
        expect(JumpCine.begin(bike(7), { ...open, clear: () => false }).side).toBe(0);
        const slope = x => Math.max(0, x) * 0.8, v = bike(7), cine = JumpCine.begin(v, { ground: slope, clear: () => true });
        for (const u of [0, 0.5, 1]) {
            const eye = cine.eyeAt(v, cine.side, u);
            expect(eye.y).toBeGreaterThanOrEqual(slope(eye.x) + T.OVER_GROUND_M - 1e-9);
        }
        // (the side the ground falls away on)
        expect(cine.eyeAt(v, cine.side, 0.5).x).toBeLessThan(0);
    });
});
