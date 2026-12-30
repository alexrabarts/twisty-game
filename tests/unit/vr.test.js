import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';

const load = (file, name) => new Function(`${fs.readFileSync(new URL(`../../js/${file}`, import.meta.url), 'utf8')}\nreturn ${name};`)();
globalThis.GamepadInput = load('gamepad.js', 'GamepadInput');
const VrRide = load('vr.js', 'VrRide');

const pad = (pull = 0, x = 0, pressed = []) => ({ buttons: Array.from({ length: 6 }, (_, k) => ({ value: k === 0 ? pull : 0, pressed: pressed.includes(k) })), axes: [0, 0, x, 0] });

describe('the controllers of a headset', () => {
    test('the right trigger is the throttle, the left the brake, and either stick steers, left positive', () => {
        const got = VrRide.read([{ handedness: 'right', gamepad: pad(1) }, { handedness: 'left', gamepad: pad(0.5, -1) }]);
        expect(got.throttle).toBe(1);
        expect(got.brake).toBeGreaterThan(0.3);
        expect(got.brake).toBeLessThan(0.6);
        expect(got.steer).toBe(1);
        expect(VrRide.read([{ handedness: 'right', gamepad: pad(0, 1) }]).steer).toBe(-1);
    });

    test('A puts the bike back and B leaves; a hand with no controller asks for nothing', () => {
        expect(VrRide.read([{ handedness: 'right', gamepad: pad(0, 0, [4]) }])).toMatchObject({ restart: true, leave: false });
        expect(VrRide.read([{ handedness: 'right', gamepad: pad(0, 0, [5]) }])).toMatchObject({ restart: false, leave: true });
        expect(VrRide.read([{ handedness: 'left', gamepad: null }])).toEqual({ steer: 0, throttle: 0, brake: 0, restart: false, leave: false });
    });
});

describe('the eyes', () => {
    test('stand over the saddle and look the way the bike heads', () => {
        const eye = VrRide.eye({ x: 10, y: 100, z: 5 }, { x: 0, z: 1 }, { y: 0 });
        expect([eye.x, eye.y, eye.z]).toEqual([10, 100 + VrRide.EYE.up, 5 - VrRide.EYE.back]);
        // A camera turned by yaw looks along (-sin, -cos)
        for (const h of [0, 1, 2.5, -2]) {
            const { yaw } = VrRide.eye({ x: 0, y: 0, z: 0 }, { x: Math.sin(h), z: Math.cos(h) }, { y: 0 });
            expect(-Math.sin(yaw)).toBeCloseTo(Math.sin(h), 6);
            expect(-Math.cos(yaw)).toBeCloseTo(Math.cos(h), 6);
        }
    });

    test('move to the side the bike leans to', () => {
        // Heading +z, the bike's left axis is +x: it dips as the bike leans left
        expect(VrRide.eye({ x: 0, y: 0, z: 0 }, { x: 0, z: 1 }, { y: -0.5 }).x).toBeGreaterThan(0.2);
        expect(VrRide.eye({ x: 0, y: 0, z: 0 }, { x: 0, z: 1 }, { y: 0.5 }).x).toBeLessThan(-0.2);
    });
});
