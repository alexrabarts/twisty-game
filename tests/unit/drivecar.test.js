/**
 * The car of debug mode (js/world/drivecar.js, CarPhysics): what it does on a flat road, near enough what the real one
 * does (the figures are the maker's, from memory), and that nothing a driver does upsets the sums:
 *   - it pulls away, tops out and stops in the time and the distance of the real one
 *   - it holds about 1 g in a bend at any speed, pushes wide at the front past it, and comes back from a lifted throttle
 *   - the handbrake throws the tail out, and it is caught again
 *   - it stands on a hill, reverses, flies off a crest and lands
 */
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';

const { CarPhysics, DriveCar } = new Function(`${readFileSync(new URL('../../js/world/drivecar.js', import.meta.url), 'utf8')}\nreturn { CarPhysics, DriveCar };`)();
const DT = 1 / 60, G = 9.81, KMH = 3.6;
const flat = { height: () => 0, grip: () => 1, drag: () => 0 };
const car = (at = {}, world = flat) => new CarPhysics({ x: 0, z: 0, yaw: 0, ...at }, world);
// Drives for `seconds` by `hands(t, car)`, and looks each step
const drive = (c, seconds, hands, look = () => {}) => {
    for (let t = 0; t < seconds; t += DT) {
        c.step(DT, { steer: 0, throttle: 0, brake: 0, hand: 0, ...hands(t, c) });
        for (const v of [c.x, c.y, c.z, c.yaw, c.vf, c.vs, c.turn, c.pitch, c.roll, c.rpm]) if (!Number.isFinite(v)) throw new Error(`not a number after ${t.toFixed(2)} s`);
        look(t + DT, c);
    }
    return c;
};

describe('on a straight road', () => {
    test('0 to 100 km/h in 4.2 to 5.2 s, and 290 to 310 km/h at the most', () => {
        let hundred = 0;
        const c = drive(car(), 90, () => ({ throttle: 1 }), (t, at) => { if (!hundred && at.vf * KMH > 100) hundred = t; });
        expect(hundred).toBeGreaterThan(4.2);
        expect(hundred).toBeLessThan(5.2);
        expect(c.vf * KMH).toBeGreaterThan(290);
        expect(c.vf * KMH).toBeLessThan(310);
        expect(Math.abs(c.x)).toBeLessThan(0.01);
        expect(c.gear).toBe(6);
    });

    test('from 100 km/h it stands within 33 to 38 m, straight', () => {
        const c = drive(car({ speed: 100 / KMH }), 3.2, () => ({ brake: 1 }), (t, at) => { if (at.vf < 0.3) at.halt = at.halt || at.z; });
        expect(c.halt).toBeGreaterThan(33);
        expect(c.halt).toBeLessThan(38);
        expect(Math.abs(c.yaw)).toBeLessThan(0.01);
    });

    test('the brake held at a stand is reverse, and the throttle takes it out again', () => {
        const c = drive(car(), 3, () => ({ brake: 1 }));
        expect(c.gear).toBe(-1);
        expect(c.vf).toBeLessThan(-3);
        drive(c, 5, () => ({ throttle: 1 }));
        expect(c.gear).toBeGreaterThan(0);
        expect(c.vf).toBeGreaterThan(5);
    });
});

describe('in a bend', () => {
    test.each([15, 25, 40])('full lock at %d m/s: 0.85 to 1.1 g, and the tail stays behind', (speed) => {
        let most = 0, slide = 0;
        drive(car({ speed }), 6, (t, c) => ({ steer: 1, throttle: c.vf < speed ? 0.5 : 0 }), (t, c) => { if (t > 1) { most = Math.max(most, c.side / G); slide = Math.max(slide, Math.abs(c.slide)); } });
        expect(most).toBeGreaterThan(0.85);
        expect(most).toBeLessThan(1.1);
        expect(slide).toBeLessThan(0.14);
    });

    test('lifted off and then floored in it, it does not spin', () => {
        let slide = 0;
        drive(car({ speed: 24 }), 8, (t) => ({ steer: 1, throttle: t < 2 ? 0.5 : t < 3 ? 0 : 1 }), (t, c) => { slide = Math.max(slide, Math.abs(c.slide)); });
        expect(slide).toBeLessThan(0.3);
    });

    test('the handbrake throws the tail out, and it comes back', () => {
        let slide = 0;
        const c = drive(car({ speed: 18 }), 7, (t) => ({ steer: t < 1.5 ? 0.8 : 0, throttle: t > 1 ? 0.3 : 0, hand: t > 0.4 && t < 1 ? 1 : 0 }), (t, at) => { slide = Math.max(slide, Math.abs(at.slide)); });
        expect(slide).toBeGreaterThan(0.3);
        expect(Math.abs(c.slide)).toBeLessThan(0.05);
        expect(Math.abs(c.turn)).toBeLessThan(0.05);
    });

    test('loose ground holds it less', () => {
        const g = (grip) => { let most = 0; drive(car({ speed: 15 }, { ...flat, grip: () => grip }), 4, () => ({ steer: 1, throttle: 0.2 }), (t, c) => { most = Math.max(most, c.side / G); }); return most; };
        expect(g(DriveCar.RULE.loose.grip)).toBeLessThan(g(1) * 0.75);
    });
});

describe('on a hill', () => {
    test('it stands on 10 %, nose down and across', () => {
        for (const yaw of [0, Math.PI / 2, Math.PI]) {
            const c = drive(car({ yaw }, { ...flat, height: (x, z) => -0.1 * z }), 5, () => ({}));
            expect(Math.hypot(c.x, c.z)).toBeLessThan(0.3);
        }
    });

    test('off a crest it flies, lands on its wheels and goes on', () => {
        let air = 0;
        const c = drive(car({ speed: 25 }, { ...flat, height: (x, z) => (z > 30 && z < 40 ? (z - 30) * 0.12 : 0) }), 5, () => ({ throttle: 0.3 }), (t, at) => { air = Math.max(air, at.air); });
        expect(air).toBeGreaterThan(0.3);
        expect(Math.abs(c.pitch)).toBeLessThan(0.05);
        expect(c.y).toBeCloseTo(CarPhysics.SPEC.heightM, 1);
        expect(c.vf).toBeGreaterThan(18);
    });

    test('a step higher than a kerb is not driven up', () => {
        const c = car({ speed: 10 }, { ...flat, height: (x, z) => (z > 10 ? 1 : 0) });
        let met = false;
        drive(c, 2, () => ({ throttle: 0.3 }), (t, at) => { met = met || at.blocked; });
        expect(met).toBe(true);
    });
});
