// Jumps off the ground (Vehicle.AIR, Vehicle.worldContact, worldFlight, worldTouchDown in js/vehicle.js;
// .agent/system/handling.md, "Off the ground"). The owner (2026-12-02): "apply ramp physics to terrain, so that if i ride
// up a slope i can jump off the terrain (and probably crash). we should allow for some big jumps at speed."
//
// Before, a world bike's height was eased toward the ground under it each step and nothing but a roadworks ramp could
// throw it. Now the ground carries the bike only while its curve asks no more than gravity of it, and where it falls
// away faster the bike flies with the speed it had. Each ride here is the real Vehicle on a small world built in
// memory (tests/helpers/world-synthetic.js), so the ground's shape is exact.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, fakeData, allTiles } from '../helpers/world-synthetic.js';

const DT = 1 / 60;
const game = loadGame();
const { THREE, Vehicle } = game;
const AIR = Vehicle.AIR;
const BASE = 100;

// A straight road along +z whose height is `profile(z)` over BASE, sampled every half metre; the land beside it is the
// same shape
function world(profile) {
    const points = [];
    for (let z = 0; z <= 700; z += 0.5) points.push({ x: 0, y: BASE + profile(z), z, heading: 0, width: 10 });
    const route = new game.WorldRoute(samplesOf(points), {});
    const ground = new game.WorldGround(route, fakeData({ tiles: allTiles(-1, 1, -1, 1), shape: (x, z) => BASE + profile(z) }));
    return { physics: game.WorldPhysics, route, ground };
}

// A rounded crest of radius R: a climb at `slope`, the curve, the same fall, flat again
function crest(R, slope = 0.25, at = 150) {
    const a = at - slope * R, b = at + slope * R, top = slope * (a - 100);
    return z => z < 100 ? 0 : z < a ? slope * (z - 100) : z < b ? top + slope * (z - a) - (z - a) ** 2 / (2 * R) : Math.max(0, top - slope * (z - b));
}

// A kicker: a ramp at `slope` over `length` m to a sharp lip, a flat table `table` m long, a fall at `slope` back down
function kicker({ slope = 0.3, length = 15, table = 20, fall = slope } = {}) {
    const lip = 100 + length, h = slope * length;
    return z => z < 100 ? 0 : z < lip ? slope * (z - 100) : z < lip + table ? h : Math.max(0, h - fall * (z - lip - table));
}

// The bike at `speed` from z = 20, the rider holding that speed on the ground (a closed throttle in the air unless
// `air` says otherwise) until z = `to` or a crash. Returns the flights and what each step saw
function ride(env, speed, { to = 400, air = () => ({ throttle: 0, brake: 0 }), setup = () => {}, each = () => {} } = {}) {
    const v = new Vehicle(new THREE.Scene());
    v.environment = env;
    const p = env.route.sample(20, {});
    v.position.set(p.x, p.y, p.z);
    v.yawAngle = 0;
    v.findNearestRoadSegment();
    v.speed = speed;
    setup(v);
    const out = { flights: [], steps: [], crashed: false, cause: null, why: null, least: 1, v };
    let flight = null;
    for (let i = 0; i < 60 * 60 && v.position.z < to; i++) {
        const input = v.isJumping ? air(v, flight) : { throttle: v.speed < speed ? 1 : 0, brake: 0 };
        v.update(DT, 0, input.throttle, input.brake, 0);
        if (v.crashed) {
            out.crashed = true;
            out.cause = v.crashCause;
            out.why = v.crashWhy;
            if (flight) flight.landing = v.lastLanding;
            break;
        }
        out.least = Math.min(out.least, v.groundLoad);
        out.steps.push({ z: v.position.z, y: v.position.y, air: v.isJumping, vy: v.jumpVelocityY, speed: v.speed, yaw: v.yawAngle, pitch: v.jumpRotation });
        if (v.isJumping && !flight) {
            flight = { z: v.position.z, vy: v.jumpVelocityY, speed: v.speed, path: [] };
            out.flights.push(flight);
        }
        if (v.isJumping) flight.path.push({ t: flight.path.length * DT, y: v.position.y, z: v.position.z, speed: v.speed, vy: v.jumpVelocityY, yaw: v.yawAngle });
        if (!v.isJumping && flight) {
            flight.landing = v.lastLanding;
            flight = null;
        }
        each(v);
    }
    return out;
}

describe('the ground holds the bike while its curve asks no more than gravity', () => {
    const R = 20;
    const env = world(crest(R));
    const launchAt = Math.sqrt(AIR.gravity * R);

    test(`a crest of radius ${R} m: no flight under its speed (${launchAt.toFixed(1)} m/s), the bike is light over it`, () => {
        for (const speed of [8, 12]) {
            const r = ride(env, speed);
            expect(r.crashed).toBe(false);
            expect(r.flights).toEqual([]);
            // Light over the top: v^2 / R of g less weight on the tyres
            expect(r.least).toBeLessThan(1 - speed * speed / R / AIR.gravity + 0.15);
        }
    });

    test('over its speed the bike leaves the ground near the top, with the vertical speed it had', () => {
        for (const speed of [16, 20]) {
            const r = ride(env, speed, { to: 175 });
            expect(r.flights.length).toBeGreaterThan(0);
            const f = r.flights[0];
            // It leaves on the curve (between its two tangent points), going up the climb's slope or less
            expect(f.z).toBeGreaterThan(150 - 0.25 * R - 1);
            expect(f.z).toBeLessThan(150 + 0.25 * R);
            expect(f.vy).toBeLessThanOrEqual(0.25 * speed + 0.05);
        }
    });

    test('on the flat the whole weight is on the tyres and the bike never leaves the ground', () => {
        const r = ride(world(() => 0), 40, { to: 300 });
        expect(r.flights).toEqual([]);
        expect(r.least).toBeGreaterThan(0.999);
    });
});

// The owner (2026-12-31): "check gravity. we seem to be able to get too much air up slopes too easily". The bike kept its
// speed over the map as the land steepened, so a 45 degree bank at 28 m/s threw it at 38 m/s: 34 m of air
describe('a bank turns speed into height and makes none', () => {
    // A bank `rise` m high at `slope`, its foot rounded over `foot` m, with flat land on top
    const bank = (slope, foot, rise = 4) => z => z < 100 ? 0 : Math.min(rise, z < 100 + foot ? slope * (z - 100) ** 2 / (2 * foot) : slope * (z - 100 - foot / 2));
    const thrown = (slope, foot, speed) => {
        const r = ride(world(bank(slope, foot)), speed, { to: 108 + foot + 4 / slope, setup: v => { v.worldCrash = () => {}; const update = v.update.bind(v); v.update = (dt, steer, throttle, ...rest) => update(dt, steer, 0, ...rest); } });
        const f = r.flights[0], foot0 = r.steps.filter(q => q.z < 99).pop();
        return { top: Math.max(...r.steps.map(q => q.y + (q.air && q.vy > 0 ? q.vy ** 2 / (2 * AIR.gravity) : 0))) - BASE, entry: foot0.speed, total: f ? Math.hypot(f.speed, f.vy) : 0 };
    };

    test.each([[0.67, 15], [0.67, 28], [1, 15], [1, 28], [1.4, 20], [1.4, 28]])('slope %d at %d m/s: never faster off the top than at the foot, nor higher than that speed reaches', (slope, speed) => {
        for (const foot of [0.5, 6]) {
            const r = thrown(slope, foot, speed);
            expect(r.total).toBeLessThan(r.entry);
            expect(r.top).toBeLessThan(r.entry ** 2 / (2 * AIR.gravity));
        }
    });

    test('a sharp foot costs more of the speed than a rounded one', () => {
        expect(thrown(1, 0.5, 20).total).toBeLessThan(thrown(1, 8, 20).total - 0.5);
    });
});

describe('a kicker throws the bike at speed and not at a crawl', () => {
    const env = world(kicker());

    test('at 5 m/s the bike rolls over the lip; at 12 m/s and more it flies off it', () => {
        const slow = ride(env, 5, { to: 160 });
        expect(slow.crashed).toBe(false);
        expect(slow.flights).toEqual([]);
        for (const speed of [12, 20, 30]) {
            // (the first flight is off the lip; a bike that lands on the table may skip off its far edge too)
            const r = ride(env, speed, { to: 200 });
            expect(r.flights.length).toBeGreaterThan(0);
            const f = r.flights[0];
            expect(Math.abs(f.z - 115)).toBeLessThan(1.5);
            // Thrown at the ramp's slope times the speed: the bike's middle is thrown once its front wheel passes the
            // lip, half a wheelbase short of it, and the wheels top out that throw's height less the suspension's give
            // they hung on before they left the ground
            const throw_ = (0.3 * f.speed) ** 2 / (2 * AIR.gravity) - 0.3 * r.v.wheelbase / 2 - r.v.airTravel();
            const top = Math.max(...f.path.map(p => p.y)) - BASE - 4.5;
            expect(Math.abs(top - throw_)).toBeLessThan(0.15);
        }
    });

    test('the flight is a parabola: gravity down, a little drag, the heading held', () => {
        const r = ride(env, 30, { to: 260 });
        const path = r.flights[0].path;
        expect(path.length).toBeGreaterThan(60);
        const t0 = path[0].t;
        // Each step the vertical speed changes by gravity and the air's drag on it, and nothing else
        const k = game.WorldPhysics.aeroDrag;
        let worst = 0;
        for (let i = 1; i < path.length - 1; i++) {
            const accel = (path[i + 1].y - 2 * path[i].y + path[i - 1].y) / (DT * DT);
            worst = Math.max(worst, Math.abs(accel + AIR.gravity + k * path[i].vy * Math.abs(path[i].vy)));
        }
        expect(worst).toBeLessThan(1e-6);
        // And that drag is small: the path is within centimetres of the plain parabola from the lip
        const y0 = path[0].y, vy0 = path[0].vy;
        const off = Math.max(...path.map(p => Math.abs(p.y - (y0 + vy0 * (p.t - t0) - AIR.gravity * (p.t - t0) ** 2 / 2))));
        expect(off).toBeLessThan(0.3);
        // The horizontal speed falls by the air's drag alone, the heading does not change
        const last = path[path.length - 1];
        const drag = game.WorldPhysics.aeroDrag * path[0].speed * path[0].speed * (last.t - t0);
        expect(path[0].speed - last.speed).toBeGreaterThan(0);
        expect(path[0].speed - last.speed).toBeLessThan(drag * 1.1);
        expect(Math.abs(last.yaw - path[0].yaw)).toBeLessThan(1e-12);
    });

    test('no cap on the air: off a big kicker at 45 m/s the bike flies for seconds and tens of metres', () => {
        const big = world(kicker({ slope: 0.5, length: 20, table: 0, fall: 0.5 }));
        const r = ride(big, 45, { to: 500 });
        const f = r.flights[0];
        const time = f.path.length * DT;
        expect(time).toBeGreaterThan(3);
        expect(f.path[f.path.length - 1].z - f.z).toBeGreaterThan(100);
        // (30 m while a ramp's sharp foot cost no speed)
        expect(Math.max(...f.path.map(p => p.y)) - BASE).toBeGreaterThan(25);
    });

    test('the same ride twice is the same to the last bit', () => {
        const a = ride(env, 20, { to: 200 }).steps, b = ride(env, 20, { to: 200 }).steps;
        expect(b).toEqual(a);
    });
});

describe('the landing rules', () => {
    const env = world(kicker());

    test('onto the table or down the far side, wheels first near its slope: a clean landing, ridden on', () => {
        for (const speed of [12, 20]) {
            const r = ride(env, speed, { to: 200 });
            expect(r.crashed).toBe(false);
            const landing = r.flights[0].landing;
            expect(landing).toBeTruthy();
            expect(landing.crash).toBe(null);
            expect(landing.into).toBeLessThan(AIR.roughShare * r.v.airHardMs());
        }
    });

    test('a long flight to the flat below: too hard, a crash with that cause', () => {
        const r = ride(env, 32, { to: 300 });
        expect(r.crashed).toBe(true);
        expect(r.cause).toMatch(/^Landed too hard/);
        expect(r.why).toBe('landing');
        expect(Vehicle.CRASH_CAUSES[r.why]).toBe('highside');
    });

    test('nose first: over the bars; tail first: looped out; leaned over: down on the side', () => {
        const nose = ride(env, 20, { to: 200, each: v => { if (v.isJumping) v.jumpRotation = 60 * Math.PI / 180; } });
        expect(nose.cause).toMatch(/front wheel first/);
        expect(Vehicle.CRASH_CAUSES[nose.why]).toBe('front');
        const tail = ride(env, 20, { to: 200, each: v => { if (v.isJumping) v.jumpRotation = -70 * Math.PI / 180; } });
        expect(tail.cause).toMatch(/rear wheel first/);
        expect(Vehicle.CRASH_CAUSES[tail.why]).toBe('highside');
        const side = ride(env, 20, { to: 200, each: v => { if (v.isJumping) v.leanAngle = 60 * Math.PI / 180; } });
        expect(side.cause).toMatch(/^Landed leaned over/);
        expect(Vehicle.CRASH_CAUSES[side.why]).toBe('lowside');
    });

    test('a skip off a small edge is no fall for a leaned bike, however far it leans; a drop is', () => {
        // The road's level, then `down` m lower: as off a road's edge onto its verge
        const edge = down => world(z => (z < 100 ? 0 : z < 100 + down ? -(z - 100) : -down));
        const leaned = { to: 130, each: v => { if (v.isJumping) v.leanAngle = 60 * Math.PI / 180; } };
        const skip = ride(edge(0.35), 10, leaned);
        expect(skip.flights.length).toBeGreaterThan(0);
        expect(skip.flights[0].landing.airS).toBeLessThan(AIR.shortS);
        expect([skip.crashed, skip.cause]).toEqual([false, null]);
        const drop = ride(edge(2), 10, leaned);
        expect(drop.cause).toMatch(/^Landed/);
    });

    test('a short bank does not set the bike turning at the whole of rateMost: the suspension takes part of the jolt', () => {
        // (half a metre up at 0.6, then level: old and new both leave it nose up, the old at the whole 1.5 rad/s)
        let rate = null;
        ride(world(z => (z < 100 ? 0 : Math.min(0.5, 0.6 * (z - 100)))), 10, { to: 125, each: v => { if (v.isJumping && rate === null) rate = v.jumpAngularVel; } });
        expect(rate).toBeLessThan(0);
        expect(Math.abs(rate)).toBeLessThan(0.75 * AIR.rateMost);
    });

    test('a little off: a rough landing, ridden on with some speed lost', () => {
        const r = ride(env, 20, { to: 200, each: v => { if (v.isJumping) v.jumpRotation = (AIR.noseDeg + 5) * Math.PI / 180 - Math.atan(-0.3); } });
        const landing = r.flights[0].landing;
        expect(r.crashed).toBe(false);
        expect(landing.rough).toBe(true);
        expect(landing.speed * (1 - AIR.roughLoss)).toBeGreaterThan(0);
    });

    test('the throttle in the air lifts the nose, the brake drops it', () => {
        const pitchAt = (input) => {
            const r = ride(env, 20, { to: 130, air: () => input });
            return r.steps.filter(s => s.air).pop().pitch;
        };
        const shut = pitchAt({ throttle: 0, brake: 0 });
        expect(pitchAt({ throttle: 1, brake: 0 })).toBeLessThan(shut - 0.05);
        expect(pitchAt({ throttle: 0, brake: 1 })).toBeGreaterThan(shut + 0.05);
    });
});
