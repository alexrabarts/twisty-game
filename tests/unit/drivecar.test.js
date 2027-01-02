/**
 * The car of debug mode (js/world/drivecar.js, CarPhysics): what it does on a flat road, near enough what the real one
 * does (the figures are the maker's, from memory), and that nothing a driver does upsets the sums:
 *   - it pulls away, tops out and stops in the time and the distance of the real one
 *   - it holds a little over 1 g in a bend at any speed, whatever the driver asks for
 *   - its tyres share one grip between turning and braking (CarPhysics.envelope): the two together are a circle
 *   - full lock and full throttle in a low gear throw the tail out, and it is held there and caught; at speed it is not
 *   - at speed a tap of the wheel moves it over and it does not swing afterwards
 *   - the handbrake throws the tail out, and it is caught again
 *   - with the tail out and the hands off the wheel the throttle alone holds the slide, pressed or fed in and out
 *   - what its nose clears it drives up, and what is steeper stops it
 *   - it stands on a hill, reverses, flies off a crest and lands
 */
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';

const { CarPhysics, DriveCar, CarTumble } = new Function(`${readFileSync(new URL('../../js/world/cartumble.js', import.meta.url), 'utf8')}\n${readFileSync(new URL('../../js/world/drivecar.js', import.meta.url), 'utf8')}\nreturn { CarPhysics, DriveCar, CarTumble };`)();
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

    test('from 100 km/h it stands within 23 to 27 m, straight', () => {
        const c = drive(car({ speed: 100 / KMH }), 3.2, () => ({ brake: 1 }), (t, at) => { if (at.vf < 0.3) at.halt = at.halt || at.z; });
        expect(c.halt).toBeGreaterThan(23);
        expect(c.halt).toBeLessThan(27);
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
    test.each([15, 25, 40])('full lock at %d m/s: 1 to 1.3 g, and the tail stays behind', (speed) => {
        let most = 0, slide = 0;
        drive(car({ speed }), 6, (t, c) => ({ steer: 1, throttle: c.vf < speed ? 0.5 : 0 }), (t, c) => { if (t > 1) { most = Math.max(most, c.side / G); slide = Math.max(slide, Math.abs(c.slide)); } });
        expect(most).toBeGreaterThan(1);
        expect(most).toBeLessThan(1.3);
        expect(slide).toBeLessThan(0.14);
    });

    // The most the tail comes out while the lock and the throttle are held, and how it stands after both are let go
    const slides = (speed, { steer = 1, throttle = 1, seconds = 3 } = {}) => {
        let most = 0, heading = 0;
        const c = drive(car({ speed }), seconds + 2.5, (t) => (t < seconds ? { steer, throttle } : {}), (t, at) => { most = Math.max(most, Math.abs(at.slide)); if (t < seconds) heading = at.yaw; });
        return { most: most * 180 / Math.PI, after: Math.abs(c.slide) * 180 / Math.PI, turn: Math.abs(c.turn), swung: Math.abs(c.yaw - heading) };
    };

    test.each([0, 4, 8, 12])('most of the lock and full throttle from %d m/s, first gear: held, the tail comes out over 15 degrees and never past 50', (speed) => {
        // (all of the lock is a doughnut, which has no such limit)
        const { most, after, turn } = slides(speed, { steer: 0.88, seconds: 5 });
        expect(most).toBeGreaterThan(15);
        expect(most).toBeLessThan(50);
        // (let go, it is straight again)
        expect(after).toBeLessThan(2);
        expect(turn).toBeLessThan(0.05);
    });

    test('second gear slides less than first, and the higher gears do not', () => {
        // (with keys a bend on full throttle is the common case: the tail comes out when both are held, at town speed)
        const first = slides(10).most, second = slides(20).most, fourth = slides(34).most;
        expect(second).toBeGreaterThan(5);
        // (held, the foot sets the angle and not the gear)
        expect(second).toBeLessThan(first + 5);
        expect(fourth).toBeLessThan(8);
    });

    // The player: the throttle of a rear-wheel drive takes nothing from the tyres that steer. Only the weight it lifts does
    test.each([60, 80, 100])('at %d km/h half throttle leaves the turn nearly what it is without, and the lock comes on at once', (kmh) => {
        const turns = (throttle) => {
            let most = 0, half = null;
            const g = [];
            drive(car({ speed: kmh / KMH }), 1.5, () => ({ steer: 1, throttle }), (t, at) => { g.push(at.vf * at.turn); });
            most = Math.max(...g);
            half = g.findIndex(each => each > most / 2) * DT;
            return { most, half };
        };
        const off = turns(0), on = turns(0.5);
        expect(on.most / off.most).toBeGreaterThan(0.9);
        // (longer at town speed: the player found it "too twitchy at low speed")
        expect(on.half).toBeLessThan(kmh < 80 ? 0.17 : 0.14);
    });

    test('it takes both: half the lock, or half the throttle, and it grips', () => {
        expect(slides(8, { steer: 0.5 }).most).toBeLessThan(10);
        expect(slides(8, { throttle: 0.45 }).most).toBeLessThan(8);
    });

    test('the opposite lock swings it the other way and does not spin it', () => {
        let most = 0;
        const c = drive(car({ speed: 12 }), 7, (t) => (t < 2 ? { steer: 1, throttle: 1 } : t < 4 ? { steer: -1, throttle: 1 } : {}), (t, at) => { most = Math.max(most, Math.abs(at.slide)); });
        expect(most).toBeLessThan(0.9);
        expect(Math.abs(c.slide)).toBeLessThan(0.05);
    });

    test.each([25, 40, 55, 70])('at %d m/s a tap of the wheel moves it over, and it does not fishtail', (speed) => {
        let swings = 0, last = 0;
        const c = drive(car({ speed }), 5, (t) => ({ steer: t < 0.3 ? 1 : 0, throttle: 0.3 }), (t, at) => {
            const way = Math.abs(at.turn) > 0.01 ? Math.sign(at.turn) : 0;
            if (t > 0.6 && way && way !== last) { swings++; last = way; }
        });
        expect(c.yaw).toBeGreaterThan(0.03);
        expect(swings).toBeLessThan(2);
    });

    test('the envelope: the turn and the brakes are the sides of a right angle, never longer together than the grip', () => {
        expect(CarPhysics.envelope(0.5, 0.5)).toEqual({ turn: 0.5, pull: 0.5 });
        for (const [turn, pull] of [[1, 1], [1, 0.5], [0.4, 1], [1, 0], [0, 1.2]]) {
            const has = CarPhysics.envelope(turn, pull);
            expect(Math.hypot(has.turn, has.pull)).toBeCloseTo(1, 6);
            expect(Math.atan2(has.pull, has.turn)).toBeCloseTo(Math.atan2(pull, turn), 6);
        }
    });

    test.each([20, 35])('braked in a bend at %d m/s it keeps turning: the g it pulls both ways at once stays near the most', (speed) => {
        const pulls = (steer, brake) => {
            let side = 0, along = 0, n = 0;
            drive(car({ speed }), 1.7, (t) => ({ steer, throttle: t < 1 ? 0.3 : 0, brake: t < 1 ? 0 : brake }), (t, c) => { if (t > 1.25) { side += c.side / G; along -= c.accel / G; n++; } });
            return { side: side / n, along: along / n, whole: Math.hypot(side, along) / n };
        };
        const turn = pulls(1, 0), half = pulls(1, 0.5), full = pulls(1, 1), straight = pulls(0, 1);
        for (const each of [turn, half, full, straight]) { expect(each.whole).toBeGreaterThan(1.05); expect(each.whole).toBeLessThan(1.85); }
        // (the player: "car steering authority seems to drop to almost nothing under braking", and "0.95g isn't enough
        // either - should be more like 1.2")
        expect(half.side).toBeGreaterThan(turn.side * 0.95);
        expect(full.side).toBeGreaterThan(turn.side * 0.85);
        expect(full.along).toBeGreaterThan(1.05);
        expect(full.along).toBeGreaterThan(straight.along * 0.65);
    });

    test('braked first and turned after, from 60, 100 and 160 km/h, it still comes round', () => {
        for (const [kmh, least] of [[60, 24], [100, 26], [160, 15]]) {
            let from = 0;
            const c = drive(car({ speed: kmh / KMH }), 1.2, (t) => ({ brake: 1, steer: t < 0.3 ? 0 : 1 }), (t, at) => { if (t < 0.3) from = at.yaw; });
            expect((c.yaw - from) * 180 / Math.PI).toBeGreaterThan(least);
        }
    });

    test.each([1, -1])('full lock and full throttle from a stand hold a doughnut (%d), and letting go ends it', (way) => {
        const c = car(), xs = [], zs = [];
        drive(c, 9, () => ({ steer: way, throttle: 1 }), (t, at) => { if (t > 5) { xs.push(at.x); zs.push(at.z); } });
        expect(c.yaw * way / (2 * Math.PI)).toBeGreaterThan(2.3);
        for (const all of [xs, zs]) expect(Math.max(...all) - Math.min(...all)).toBeLessThan(6);
        expect(Math.abs(Math.atan2(c.vs, c.vf))).toBeGreaterThan(0.8);
        drive(c, 3, () => ({ throttle: 0.5 }));
        expect(c.loop).toBe(0);
        expect(c.vf).toBeGreaterThan(3);
        expect(Math.abs(c.turn)).toBeLessThan(0.1);
        expect(Math.abs(c.vs)).toBeLessThan(0.5);
    });

    test('without the help the front wheels go only where the hands turn them, and a slide is caught by hand', () => {
        const hands = (t, c) => {
            if (t < 0.8) return { steer: 1, throttle: 1 };
            const slide = Math.atan2(c.vs, c.vf);
            return { steer: slide < -0.1 ? -1 : slide > 0.1 ? 1 : 0, throttle: 0.3 };
        };
        const loose = car({ speed: 50 / KMH });
        loose.free = true;
        drive(loose, 2, () => ({ steer: 1, throttle: 1 }), (t, c) => { if (t > 0.3) expect(c.steer).toBeGreaterThan(0); });
        expect(Math.abs(Math.atan2(loose.vs, loose.vf))).toBeGreaterThan(0.6);
        const caught = car({ speed: 50 / KMH });
        caught.free = true;
        drive(caught, 4, hands);
        expect(Math.abs(caught.turn)).toBeLessThan(0.05);
        expect(caught.vf).toBeGreaterThan(10);
        // (no fishtail of its own at speed)
        const fast = car({ speed: 160 / KMH });
        fast.free = true;
        drive(fast, 3, (t) => ({ steer: t < 0.25 ? 1 : 0, throttle: 0.5 }));
        expect(Math.abs(fast.turn)).toBeLessThan(0.02);
    });

    // The player: "if you catch the slide enough you keep the grip and don't slide the opposite direction"
    test.each([[50, 1.2], [70, 0.9], [70, 1.2], [110, 1]])('without the help a slide at %d km/h, caught with a hand 0.2 s late, never goes out on the other side', (kmh, on) => {
        for (const held of [false, true]) {
            const c = car({ speed: kmh / KMH }), seen = [];
            let most = 0, other = 0;
            c.free = true;
            drive(c, on + 3, (t, at) => {
                seen.push(at.vf > 3 ? Math.atan2(at.vs, at.vf) : 0);
                const late = seen[Math.max(0, seen.length - 13)];
                if (t < on) return { steer: 1, throttle: 1, hand: t > on - (kmh > 100 ? 0.5 : 0.35) ? 1 : 0 };
                return { throttle: 0.4, steer: held ? (t > on + 0.2 && t < on + 0.7 ? -1 : 0) : late < -0.12 ? -1 : late > 0.12 ? 1 : 0 };
            }, (t, at) => { const drift = at.vf > 3 ? Math.atan2(at.vs, at.vf) : 0; most = Math.max(most, -drift); other = Math.max(other, drift); });
            expect(most).toBeGreaterThan(0.12);
            // (the tail's first step outward in the bend is the other sign: 0.06 rad of it)
            expect(other).toBeLessThan(0.1);
            expect(Math.abs(c.turn)).toBeLessThan(0.05);
        }
    });

    // The player: "it feels a bit too much on rails now"
    test('a slide is caught by the lock and not by the help: later takes longer and goes further', () => {
        const caught = (late) => {
            const c = car({ speed: 70 / KMH });
            let on = null, most = 0, end = 0;
            c.free = true;
            drive(c, 6, (t, at) => {
                const drift = at.vf > 3 ? Math.atan2(at.vs, at.vf) : 0;
                if (on === null && drift < -0.26) on = t;
                return on === null || t < on + late ? { steer: 1, throttle: 1, hand: t > 0.6 && t < 1 ? 1 : 0 } : { steer: drift < -0.1 ? -1 : 0, throttle: 0.4 };
            }, (t, at) => { const drift = Math.abs(Math.atan2(at.vs, Math.max(0.1, at.vf))); if (on !== null) { most = Math.max(most, drift); if (drift > 0.07) end = t - on; } });
            return { most, end };
        };
        const soon = caught(0.15), late = caught(0.3);
        expect(late.most).toBeGreaterThan(soon.most * 1.3);
        expect(late.end).toBeGreaterThan(soon.end * 1.2);
        expect(late.most).toBeLessThan(1.1);
    });

    test('without the help a slide that is caught too late is a spin', () => {
        const c = car({ speed: 50 / KMH });
        c.free = true;
        let most = 0;
        drive(c, 5, (t) => (t < 2.4 ? { steer: 1, throttle: 1 } : { steer: -1, throttle: 0.3 }), (t, at) => { most = Math.max(most, Math.abs(Math.atan2(at.vs, at.vf))); });
        expect(most).toBeGreaterThan(1.3);
    });

    test('the handbrake throws the tail out, and it comes back', () => {
        let slide = 0;
        const c = drive(car({ speed: 18 }), 7, (t) => ({ steer: t < 1.5 ? 0.8 : 0, throttle: t > 1 ? 0.3 : 0, hand: t > 0.4 && t < 1 ? 1 : 0 }), (t, at) => { slide = Math.max(slide, Math.abs(at.slide)); });
        expect(slide).toBeGreaterThan(0.3);
        expect(Math.abs(c.slide)).toBeLessThan(0.05);
        expect(Math.abs(c.turn)).toBeLessThan(0.05);
    });

    // The player: "it's too twitchy at low speed, not enough steering authority at high speed, catching slides is too snappy"
    test.each([false, true])('at a walk the wheels come round as hands turn them, and let go the car runs straight at once (no help: %s)', (free) => {
        const c = car({ speed: 4 });
        c.free = free;
        let first = 0;
        drive(c, 1, (t, at) => ({ steer: 1, throttle: at.vf < 4 ? 0.3 : 0 }), (t, at) => { if (t <= 0.101) first = Math.abs(at.steer); });
        expect(first).toBeLessThan(0.22);
        expect(Math.abs(c.steer)).toBeGreaterThan(0.35);
        for (const speed of [15, 30, 45]) {
            const at = car({ speed });
            at.free = free;
            drive(at, 1, () => ({ steer: 1, throttle: 0.3 }));
            expect(at.turn).toBeGreaterThan(0.2);
            drive(at, 0.4, () => ({ throttle: 0.3 }));
            expect(Math.abs(at.turn)).toBeLessThan(0.1);
        }
    });

    test.each([[false, 28], [true, 28], [false, 38], [true, 38]])('a driver with keys and a reaction of 0.2 s keeps it on a winding road (no help: %s, %d m/s)', (free, v) => {
        // (bends that ask for 0.6 g, with straights between; the car this replaces was 36 m off the line at 137 km/h)
        const R = v * v / (G * 0.6), road = [], seen = [], ds = 0.5;
        for (let i = 0, x = 0, z = 0, h = 0, left = 40, n = 0, k = 0; i < 2400; i++) {
            road.push([x, z, h]);
            h += k * ds; x += Math.sin(h) * ds; z += Math.cos(h) * ds;
            if ((left -= ds) <= 0) { n++; k = n % 2 ? (n % 4 === 1 ? 1 : -1) / R : 0; left = n % 2 ? 90 : v * 1.2; }
        }
        const c = car({ speed: v });
        c.free = free;
        let on = 0, key = 0, worst = 0;
        drive(c, 1000 / v, (t, at) => {
            for (let j = on, best = Infinity; j < on + 12; j++) { const d = (road[j][0] - at.x) ** 2 + (road[j][1] - at.z) ** 2; if (d < best) { best = d; on = j; } }
            const [x, z, h] = road[on], to = road[on + Math.round((3 + v * 0.55) / ds)];
            worst = Math.max(worst, Math.abs((at.x - x) * Math.cos(h) - (at.z - z) * Math.sin(h)));
            const off = Math.atan2(to[0] - at.x, to[1] - at.z) - at.yaw - Math.atan2(at.vs, at.vf) * 0.5;
            seen.push(Math.atan2(Math.sin(off), Math.cos(off)));
            const late = seen[Math.max(0, seen.length - 12)];
            key = Math.abs(late) > 0.05 ? Math.sign(late) : Math.abs(late) < 0.02 ? 0 : key;
            return { steer: key, throttle: Math.max(0, Math.min(1, (v - at.vf) * 0.5 + 0.15)) };
        });
        expect(worst).toBeLessThan(5);
    });

    // "i want it to oversteer more easily": held for a second, lock and throttle bring the tail well out at any town speed
    test.each([[11, false], [14, false], [18, false], [22, false], [11, true], [14, true], [18, true], [22, true]])('full throttle in a bend at %d m/s brings the tail out within 1.2 s (no help: %s)', (speed, free) => {
        const c = car({ speed });
        c.free = free;
        drive(c, 1.2, () => ({ steer: 1, throttle: 1 }));
        expect(Math.abs(c.slide)).toBeGreaterThan(0.24);
        expect(Math.abs(c.slide)).toBeLessThan(0.7);
    });

    test('the foot off in a bend at 18 m/s lets the tail step out, and it comes back by itself', () => {
        for (const free of [false, true]) {
            const c = car({ speed: 18 });
            let most = 0;
            c.free = free;
            drive(c, 2.5, (t) => ({ steer: 1, throttle: t < 0.5 ? 1 : 0 }), (t, at) => { if (t > 0.5) most = Math.max(most, Math.abs(at.slide)); });
            expect(most).toBeGreaterThan(free ? 0.07 : 0.1); // (little of it without the help, on purpose)
            expect(Math.abs(c.slide)).toBeLessThan(0.25);
        }
    });

    // The catch took each bend with over 4 degrees of slip for a slide, and the other key did nothing until it had "come in"
    test.each([12, 16, 22, 30, 40])('from one bend into the next at %d m/s the wheels never stand straight while the key is held', (speed) => {
        for (const free of [false, true]) for (const lifts of [false, true]) {
            const c = car({ speed });
            c.free = free;
            let dead = 0;
            drive(c, 2, (t) => ({ steer: t < 1 ? 1 : -1, throttle: lifts && t > 0.9 ? 0 : 0.5 }), (t, at) => { if (t > 1.15 && Math.abs(at.turn) < 0.06 && Math.abs(at.steer) < 0.04) dead += DT; });
            expect(dead).toBeLessThan(0.1);
        }
    });

    test.each([50, 70, 110])('a slide at %d km/h that is caught comes in and does not snap back', (kmh) => {
        let back = 0;
        const c = car({ speed: kmh / KMH });
        c.free = true;
        drive(c, 4, (t, at) => {
            const drift = at.vf > 3 ? Math.atan2(at.vs, at.vf) : 0;
            if (t < 1.1) return { steer: 1, throttle: 1, hand: t > 0.75 ? 1 : 0 };
            return { steer: drift < -0.12 ? -1 : 0, throttle: 0.4 };
        }, (t, at) => { if (t > 1.1) back = Math.max(back, -at.turn); });
        // (rad/s the other way: it was 1.5 at 50 km/h)
        expect(back).toBeLessThan(1);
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

describe('off its wheels (CarTumble)', () => {
    const ramp = (wide, high) => (x, z) => (z > 20 && z < 30 && (!wide || x > 0) ? high * (z - 20) / 10 : 0);
    const over = (speed, height, seconds = 12) => {
        const c = car({ speed: speed / KMH }, { ...flat, height });
        let least = 1, turned = 0;
        drive(c, seconds, () => ({}), (t, at) => { if (at.over) { least = Math.min(least, at.over.up); turned += Math.hypot(...at.over.w) * DT; } });
        return { c, least, turned };
    };

    test('a ramp under the wheels of one side puts it on its roof, and there it comes to rest', () => {
        const { c, least } = over(80, ramp(true, 1.6));
        expect(least).toBeLessThan(-0.9);
        expect(c.over).not.toBeNull();
        expect(c.over.stillS).toBeGreaterThan(1.5);
        // (on the ground, neither in it nor over it)
        expect(c.y).toBeGreaterThan(0.6);
        expect(c.y).toBeLessThan(1);
    });

    test('faster it goes round more than once', () => {
        expect(over(110, ramp(true, 1.6)).turned).toBeGreaterThan(3 * Math.PI);
    });

    test('a jump off a straight ramp ends on its wheels, and it drives on', () => {
        const { c, least } = over(70, ramp(false, 1.2), 4);
        expect(least).toBeGreaterThan(0.6);
        expect(c.over).toBeNull();
        drive(c, 4, () => ({ throttle: 1 }));
        expect(c.vf).toBeGreaterThan(15);
    });

    test('a flat road and a hard stop never take it off its wheels', () => {
        const c = car({ speed: 50 });
        drive(c, 2, () => ({ steer: 1, throttle: 1 }), (t, at) => expect(at.over).toBeNull());
        drive(c, 3, () => ({ steer: -1, brake: 1 }), (t, at) => expect(at.over).toBeNull());
    });
});

describe('a slide held on the throttle, the hands off the wheel', () => {
    // Thrown out to 12 degrees with the lock and the throttle, then only the foot
    const slid = (kmh, free, foot, seconds = 3) => {
        const c = car({ speed: kmh / KMH }), seen = [];
        c.free = free;
        for (let t = 0; Math.abs(c.slide || 0) < 0.21 && t < 4; t += DT) c.step(DT, { steer: 1, throttle: 1, brake: 0, hand: 0 });
        drive(c, seconds, t => ({ throttle: foot(t) }), (t, at) => { if (t > seconds - 1) seen.push(Math.abs(at.slide) * 180 / Math.PI); });
        return seen.reduce((a, b) => a + b, 0) / seen.length;
    };
    const each = [40, 58, 86].flatMap(kmh => [[kmh, false], [kmh, true]]);

    test.each(each)('at %i km/h (Track %s): all of it holds a wide one, part of it a smaller one, none ends it', (kmh, free) => {
        const all = slid(kmh, free, () => 1), part = slid(kmh, free, () => 0.6);
        expect(all).toBeGreaterThan(26);
        expect(all).toBeLessThan(40);
        expect(part).toBeGreaterThan(14);
        expect(part).toBeLessThan(all - 5);
        expect(slid(kmh, free, () => 0)).toBeLessThan(2);
    });

    test.each(each)('at %i km/h (Track %s): a key let up three times a second holds it', (kmh, free) => {
        expect(slid(kmh, free, t => (t * 3 % 1 < 0.8 ? 1 : 0))).toBeGreaterThan(15);
    });

    test('a straight road and full throttle start none', () => {
        const c = drive(car({ speed: 10 }), 5, () => ({ throttle: 1 }));
        expect(Math.abs(c.slide)).toBeLessThan(0.01);
        expect(c.drift).toBe(0);
    });
});

describe('a bank ahead', () => {
    // 3 m high, met straight on: how high it came and how hard its nose hit
    const up = (deg, kmh) => {
        const slope = Math.tan(deg * Math.PI / 180), c = car({ speed: kmh / KMH }, { ...flat, height: (x, z) => Math.max(0, Math.min(3, (z - 12) * slope)) });
        let high = 0, met = 0;
        drive(c, 4, () => ({ throttle: 0.5 }), (t, at) => { high = Math.max(high, Math.min(...at.wheels.map(w => w.ground))); met = Math.max(met, at.nosed); });
        return { high, met };
    };

    test('10 degrees is a hill: it drives up and nothing touches', () => {
        const { high, met } = up(10, 36);
        expect(high).toBeGreaterThan(2.9);
        expect(met).toBeLessThan(0.5);
    });

    test.each([35, 45])('%i degrees stops its nose', (deg) => {
        const { high, met } = up(deg, 36);
        expect(high).toBeLessThan(1);
        expect(met).toBeGreaterThan(3);
    });
});

// The riders' other cars (CarPhysics.KINDS) against the published figures of the real types
describe('the other kinds', () => {
    const made = (kind, speed = 0, free = false) => Object.assign(new CarPhysics({ x: 0, z: 0, yaw: 0, speed }, flat, kind), { free });
    const pedals = (told) => ({ steer: 0, throttle: 0, brake: 0, hand: 0, ...told });
    const run = (c, seconds, told, look = () => {}) => { for (let t = 0; t < seconds; t += DT) { c.step(DT, pedals(typeof told === 'function' ? told(c) : told)); look(c, t); } return c; };
    const KINDS = { highrev: [5.8, 7.2, 230, 265], longnose: [6.5, 8, 215, 240], saloon00: [9.2, 11.5, 185, 210], tiny: [30, 50, 98, 120] };

    test.each(Object.entries(KINDS))('%s: its sprint, its top speed, its brakes', (kind, [soon, late, slow, fast]) => {
        let sprint = null;
        const c = run(made(kind), 70, { throttle: 1 }, (car, t) => { if (sprint === null && car.vf * KMH > 100) sprint = t; });
        expect(sprint).toBeGreaterThan(soon);
        expect(sprint).toBeLessThan(late);
        expect(c.vf * KMH).toBeGreaterThan(slow);
        expect(c.vf * KMH).toBeLessThan(fast);
        const b = made(kind, 100 / KMH);
        let stop = null;
        run(b, 6, { brake: 1 }, car => { if (stop === null && car.vf < 0.5) stop = car.z; });
        // (stronger brakes than the real cars have, as the black coupe's are: the owner asked for them)
        expect(stop).toBeGreaterThan(22);
        expect(stop).toBeLessThan(44);
    });

    test.each(Object.keys(KINDS))('%s stands on its wheels at rest, and holds a full lock without a roll', (kind) => {
        const c = run(made(kind), 2, {});
        expect(Math.abs(c.y - c.spec.heightM)).toBeLessThan(0.03);
        expect(c.wheels.reduce((sum, w) => sum + w.load, 0)).toBeCloseTo(c.spec.kg * G, -2);
        for (const v of [40, 80, 120]) expect(run(made(kind, v / KMH), 4, { steer: 1 }).over).toBeFalsy();
    });

    test('the throttle brings the tail out on the cars driven behind, and never on the one driven in front', () => {
        const most = (kind) => { let out = 0; run(made(kind, 50 / KMH, true), 2, { steer: 1, throttle: 1 }, c => { out = Math.max(out, Math.abs(c.slide || 0) * 57.3); }); return out; };
        for (const kind of ['highrev', 'longnose', 'tiny']) expect(most(kind)).toBeGreaterThan(20);
        expect(most('saloon00')).toBeLessThan(6);
        let hand = 0;
        run(made('saloon00', 50 / KMH), 1, { steer: 1, hand: 1 }, c => { hand = Math.max(hand, Math.abs(c.slide || 0) * 57.3); });
        expect(hand).toBeGreaterThan(20);
    });

    test.each(Object.keys(KINDS))('%s thrown on its roof lies on the ground at its own size, and comes to rest', (kind) => {
        const c = made(kind, 15);
        c.step(DT, pedals());
        c.over = new CarTumble(c);
        c.over.p[1] += 1.5;
        c.over.kick([0, 2, 0], [0, 0, 5]);
        let most = 0;
        run(c, 8, {}, () => { most = Math.max(most, c.y); });
        expect(most).toBeLessThan(4);
        // (one that came down on its wheels may still roll out)
        expect(Math.abs(c.vf)).toBeLessThan(c.over ? 0.6 : 3.5);
        // (the middle of it is no lower than half its roof and no higher than its side)
        expect(c.y).toBeGreaterThan(0.3);
        expect(c.y).toBeLessThan(1);
    });

    test.each(['flatsix', ...Object.keys(KINDS)])('%s rolling backwards with no foot on a pedal slows down', (kind) => {
        const c = made(kind, -6);
        run(c, 5, {});
        expect(Math.abs(c.vf)).toBeLessThan(5.8);
        run(c, 25, {});
        expect(Math.abs(c.vf)).toBeLessThan(2.5);
    });

    test('the points a rolled coupe lies on are those it had', () => {
        const near = (a, b) => a.forEach((at, i) => at.forEach((v, j) => expect(Math.abs(v - b[i][j])).toBeLessThan(0.02)));
        near(CarTumble.pointsOf(CarPhysics.SPEC), [...CarTumble.RULE.wheels, ...CarTumble.RULE.shell]);
    });

    test('the black coupe keeps its own numbers', () => {
        expect(CarPhysics.specOf('flatsix')).toBe(CarPhysics.SPEC);
        expect(CarPhysics.specOf('anything')).toBe(CarPhysics.SPEC);
    });
});
