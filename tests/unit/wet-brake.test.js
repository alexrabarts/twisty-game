// Hard on the brake in a wet bend, the front lets go (Vehicle.wetFront). The owner: "in wet conditions, rather than
// creating smoke under hard braking while turning, let's create a low side crash"
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { THREE, Vehicle, WorldPhysics, WorldLooks } = loadGame();
const DT = 1 / 60;
const rain = { lateralFriction: WorldLooks.grip.rain.lateral, brakeForce: WorldLooks.grip.rain.brake, acceleration: WorldLooks.grip.rain.acceleration };

// A bike on a plane: `steer` and `brake` of the time (s), down to 4 m/s (slower, a leaned bike tips over in any
// weather); how it ends
function ride({ wet = true, speed = 24, steer = 1, leanS = 1.2, brake, forS = 3, wheels = null }) {
    const v = new Vehicle(new THREE.Scene());
    v.environment = { physics: WorldPhysics, route: { unitCount: 0, fromUnits: u => u, project: () => ({ index: -1 }), sample: () => ({ grade: 0, flags: {} }) } };
    v.assistLevel = 'off';
    const share = wet === true ? rain : wet || { lateralFriction: 1, brakeForce: 1, acceleration: 1 };
    v.weatherSystem = { weatherPhysics: () => share, getPhysicsMultipliers: () => share };
    if (wheels) Object.assign(v, wheels);
    v.speed = speed;
    let wash = 0;
    for (let t = 0; t < leanS + forS && !v.crashed && v.speed > 4; t += DT) {
        if (t < leanS) v.speed = speed;
        const b = t < leanS ? 0 : typeof brake === 'function' ? brake(t - leanS) : brake;
        v.updateWorldSpeed(DT, 0, b);
        v.updateWorldPhysics(DT, steer);
        wash = Math.max(wash, v.wetBrakeTimerMs);
        v.fellAt = t - leanS;
    }
    return { crashed: !!v.crashed, why: v.crashWhy, cause: v.crashCause, at: v.fellAt, wash, speed: v.speed };
}

describe('the brake in a wet bend', () => {
    test('held hard at full lean it is a low side, half a second after the brake', () => {
        const end = ride({ brake: 1 });
        expect(end.crashed).toBe(true);
        expect(end.why).toBe('grip');
        expect(end.at).toBeGreaterThan(0.4);
        expect(end.at).toBeLessThan(0.8);
    });

    test('in the dry the same brake never falls', () => {
        expect(ride({ wet: false, brake: 1 }).crashed).toBe(false);
    });

    test('upright, a stop from any speed stays up', () => {
        for (const speed of [15, 30, 50]) expect(ride({ steer: 0, speed, brake: 1, forS: 8 })).toMatchObject({ crashed: false, wash: 0 });
    });

    test('a short brake or a light one costs no fall', () => {
        const tapped = ride({ brake: t => (t % 0.9 < 0.3 ? 1 : 0) });
        expect(tapped.crashed).toBe(false);
        expect(tapped.wash).toBeGreaterThan(0);
        expect(ride({ brake: 0.45 }).crashed).toBe(false);
    });

    test('a few drops of rain, walking pace and a filmed ride do not fall', () => {
        expect(ride({ wet: { lateralFriction: 0.98, brakeForce: 0.95, acceleration: 1 }, brake: 1 }).crashed).toBe(false);
        expect(ride({ speed: 7, brake: 1 }).crashed).toBe(false);
        expect(ride({ brake: 1, wheels: { cine: { y: () => NaN, grade: 0, trips: 0 } } }).crashed).toBe(false);
    });
});
