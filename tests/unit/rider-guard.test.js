/**
 * @jest-environment node
 */
// The easy rider mode's help (js/world/riderguard.js). The owner, 26 December 2026: "a kids/assisted rider mode that
// guides the player back to the middle of the track if they drift to the edge and automatically brakes if they are going
// too fast into a corner". Held here, on the shipped Tremola with its hairpins:
//   - a child who holds the throttle and never steers, one who holds a steer key all the way, and one who hits keys at
//     random, get many times as far as on the bike alone
//   - the road is the rider's: a pass by the other lane and back has no help at all, on every straight, either way (the
//     owner, the same day: "easy mode is too restrictive. it should only take effect when near the edges. i can't even
//     overtake a car"; until then the guard held the bike in its lane)
//   - the brake comes before a bend by itself, and the guard never opens the throttle
//   - with the mode off nothing is changed
import { describe, test, expect, beforeAll, afterEach } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const DT = 1 / 60;
const game = loadGame();
const { THREE, WorldEnvironment, Vehicle, RiderGuard, LanePilot, Route, Tuning, WorldAssist, CHARACTERS } = game;
const RiderModes = new Function('Tuning', 'WorldAssist', 'RiderGuard', 'console', `${loadScript('ridermodes.js')}\nreturn RiderModes;`)(Tuning, WorldAssist, RiderGuard, console);
const guarded = () => RiderModes.MODES.find(mode => mode.guard);
const seeded = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

let env;
beforeAll(async () => {
    const { fetchFn } = diskFetch();
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'tremola', fetchFn, models: null, digest: async () => '0' });
}, 300000);
afterEach(() => RiderModes.set(RiderModes.DEFAULT));

// A ride from s0 for `metres`, the inputs of `child(tick)`; what the bike did
async function ride(child, { s0, metres, character = CHARACTERS[0], bike = null, start = 0, lean = true }) {
    const v = new Vehicle(new THREE.Scene(), null, character, bike, { model: false }), route = env.route;
    // (what the guard alone does to the steer: the quicker lean before a run off the road takes the bike another way)
    if (!lean) v.saveLean = null;
    v.environment = env;
    const at = route.sample(s0, {}), lane = route.laneOffset(s0) * (at.x === undefined ? 0 : 1);
    v.position.set(at.x + Math.cos(at.heading) * lane, at.y, at.z - Math.sin(at.heading) * lane);
    v.yawAngle = at.heading;
    v.findNearestRoadSegment();
    v.speed = start;
    await env.streamer.settle({ x: at.x, z: at.z }, s0);
    const guard = new RiderGuard(), out = { crashed: false, off: -Infinity, braked: 0, top: 0, helped: 0, away: 0, changed: 0, ticks: 0, s: s0, ridden: 0 };
    let settled = s0;
    for (let tick = 0; tick < 60 * 600 && out.s < s0 + metres; tick++) {
        const s = v.projection.index >= 0 ? v.projection.s : s0;
        if (Math.abs(s - settled) > 100) { await env.streamer.settle({ x: v.position.x, z: v.position.z }, s); settled = s; }
        const asked = { steer: 0, throttle: 0, brake: 0, wheelie: 0, ...child(tick, v) }, q = v.projection;
        // Away from both edges: 1.9 m and a second from either, as the bike heads and the road bends
        const drift = v.speed * Math.sin(v.yawAngle - (q.heading || 0)), room = q.index >= 0 ? q.width / 2 - Math.abs(q.lateral) : 0, away = room > 1.9 && room > Math.abs(drift) + 0.5 * v.speed * v.speed * Math.abs(q.index >= 0 ? route.curvatureAt(q.s, 8) : 0);
        const input = guard.step(v, { ...asked }, DT);
        if (away) { out.away++; if (input.steer !== asked.steer || input.wheelie !== asked.wheelie) out.changed++; }
        v.update(DT, input.steer, input.throttle, input.brake, input.wheelie);
        const p = v.projection;
        out.s = p.s; out.ticks = tick + 1; out.top = Math.max(out.top, v.speed);
        out.off = Math.max(out.off, Math.abs(p.lateral) - p.width / 2); out.ridden += v.speed * DT;
        if (out.off === Math.abs(p.lateral) - p.width / 2) out.offAt = Math.round(p.s);
        if (guard.braked) out.braked++;
        if (guard.share > 0.5) out.helped++;
        if (v.crashed) { out.crashed = v.crashCause || v.crashWhy || true; break; }
    }
    return out;
}

const random = seeded(7);
let mash = {};
const CHILDREN = {
    'holds the throttle and never steers': () => ({ throttle: 1 }),
    'holds the throttle and the left key': () => ({ throttle: 1, steer: 1 }),
    'holds the throttle and the right key': () => ({ throttle: 1, steer: -1 }),
    'hits keys at random': (tick) => {
        if (tick % 20 === 0) mash = { throttle: random() < 0.8 ? 1 : 0, steer: Math.floor(random() * 3) - 1, brake: random() < 0.05 ? 1 : 0, wheelie: random() < 0.2 ? 1 : 0 };
        return mash;
    }
};
const SPANS = [[200, 2600], [4300, 2600], [8600, 2600]];

// (the owner, the same day: "don't limit to 56mph - that's too slow and no fun. we can allow some crashes, just use the
// edge nudging and auto-braking to reduce the number of crashes")
describe('a child on the Tremola', () => {
    // How far each rides on the three spans (a child who turns round by his own steer rides on), and how many of them it crashes on
    const total = async (child, mode) => {
        const sum = { metres: 0, crashes: 0, top: 0, braked: 0 };
        for (const [s0, metres] of SPANS) {
            RiderModes.set(mode);
            const out = await ride(child, { s0, metres });
            if (process.env.SHOW) process.stdout.write(`${mode} ${s0}: ${JSON.stringify(out)}\n`);
            sum.metres += Math.min(metres, out.ridden); sum.crashes += out.crashed ? 1 : 0; sum.top = Math.max(sum.top, out.top); sum.braked += out.braked;
        }
        return sum;
    };

    // (the owner, the same day: "it should still respond to user input unless we're at the edge of the road")
    test('who never steers rides 7.8 km with one crash at most, and fast', async () => {
        const out = await total(CHILDREN['holds the throttle and never steers'], guarded().id);
        expect(out.crashes).toBeLessThanOrEqual(1);
        expect(out.metres).toBeGreaterThan(6000);
        expect(out.top).toBeGreaterThan(35);
        expect(out.braked).toBeGreaterThan(300);
    }, 300000);

    test('has the steer it gives, everywhere but at an edge', async () => {
        RiderModes.set(guarded().id);
        for (const name of ['hits keys at random', 'holds the throttle and the left key']) {
            const out = await ride(CHILDREN[name], { s0: 200, metres: 1300, lean: false });
            expect(out.away).toBeGreaterThan(150);
            expect(out.changed).toBe(0);
        }
    }, 300000);

    for (const name of Object.keys(CHILDREN)) test(`who ${name} gets five times as far as without the mode`, async () => {
        const helped = await total(CHILDREN[name], guarded().id), alone = await total(CHILDREN[name], RiderModes.DEFAULT);
        expect(alone.crashes).toBe(SPANS.length);
        expect(helped.metres).toBeGreaterThan(5 * alone.metres);
    }, 300000);
});

describe('what it leaves to the rider', () => {
    const middle = (speed) => {
        const v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], null, { model: false }), s = 2700;
        v.environment = env;
        const at = env.route.sample(s, {}), lane = env.route.laneCurve(env.route.toUnits(s), 1, 0, 0, {});
        v.position.set(lane.x, at.y, lane.z);
        v.yawAngle = lane.heading;
        v.findNearestRoadSegment();
        v.speed = speed;
        return v;
    };

    test('in the middle of the lane, slowly, the inputs pass; the throttle is never opened for the rider', () => {
        RiderModes.set(guarded().id);
        const guard = new RiderGuard(), v = middle(4);
        expect(guard.step(v, { steer: 0.1, throttle: 0.4, brake: 0, wheelie: 0 }, DT)).toMatchObject({ throttle: 0.4, brake: 0, wheelie: 0 });
        expect(guard.share).toBe(0);
        expect(guard.step(v, { steer: 0, throttle: 0, brake: 0.3, wheelie: 0 }, DT)).toMatchObject({ throttle: 0, brake: 0.3 });
    });

    test('a pass by the other lane and back is the rider\'s own, on every straight, either way', async () => {
        const route = env.route, straights = [];
        for (let s = env.startS + 200; s < env.endS - 400; s += 50) {
            let most = 0;
            for (let a = -20; a <= 160; a += 5) most = Math.max(most, Math.abs(route.curvatureAt(s + a, 8)));
            if (most < 1 / 200 && (!straights.length || s - straights[straights.length - 1] > 700)) straights.push(s);
        }
        expect(straights.length).toBeGreaterThan(3);
        RiderModes.set(guarded().id);
        const helped = [];
        for (const s0 of straights) for (const direction of [1, -1]) for (const speed of [14, 25]) {
            const s = direction === 1 ? s0 : s0 + 140, at = route.sample(s, {}), lane = LanePilot.lane(route, direction).at(route.toUnits(s) * direction, {});
            await env.streamer.settle({ x: at.x, z: at.z }, s);
            const v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], null, { model: false });
            v.environment = env;
            v.position.set(lane.x, at.y, lane.z);
            v.yawAngle = lane.heading;
            v.findNearestRoadSegment();
            v.speed = speed;
            const guard = new RiderGuard(), rider = new LanePilot(LanePilot.lane(route, direction)), out = -Route.keepRight(1) * 2 * route.laneOffset(s);
            let share = 0, far = 0;
            // (out for the other lane's middle, along it, and back, in 140 m)
            for (let gone = 0; gone < 140; gone += v.speed * DT) {
                const told = rider.drive(v, { speed, offset: gone > 10 && gone < 80 ? out : 0, dt: DT }, {});
                const input = guard.step(v, { steer: told.steer, throttle: told.throttle, brake: told.brake, wheelie: 0 }, DT);
                v.update(DT, input.steer, input.throttle, input.brake, 0);
                share = Math.max(share, guard.share);
                far = Math.max(far, Math.abs(v.projection.lateral - Route.keepRight(1) * direction * route.laneOffset(s)));
            }
            if (process.env.SHOW) process.stdout.write(`pass ${s} ${direction} ${speed}: share ${share.toFixed(2)}, ${far.toFixed(1)} m across of ${Math.abs(out).toFixed(1)}, width ${at.width.toFixed(1)}\n`);
            if (share > 0.01 || v.crashed || far < 0.8 * Math.abs(out)) helped.push(`${s} ${direction} at ${speed} m/s: ${share.toFixed(2)} of the steer, ${far.toFixed(1)} m of ${Math.abs(out).toFixed(1)}`);
        }
        expect(helped).toEqual([]);
    }, 300000);

    test('roadworks are open to a rider who steers for them, and one who does not is kept out', () => {
        RiderModes.set(guarded().id);
        const v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], null, { model: false }), s0 = 3000, at = env.route.sample(s0, {}), was = env.roadworks;
        v.environment = env;
        const lane = Route.keepRight(1) * env.route.laneOffset(s0), closed = Math.sign(lane);
        // (the bike on the road's middle, over the line toward the closed lane; the open one is the other)
        const site = { s: s0, x: at.x, z: at.z }, put = (across, yaw) => {
            v.position.set(at.x + Math.cos(at.heading) * across, at.y, at.z - Math.sin(at.heading) * across);
            v.yawAngle = at.heading + yaw; v.speed = 7; v.leanAngle = 0; v.crashed = v.isJumping = false;
            v.findNearestRoadSegment();
        };
        const steer = (guard, value, ticks) => { let input; for (let k = 0; k < ticks; k++) input = guard.step(v, { steer: value, throttle: 0, brake: 0, wheelie: 0 }, DT); return input.steer; };
        try {
            env.roadworks = { siteAt: () => site, pilotLane: () => -lane, diversions: [] };
            put(closed * 0.6, closed * 0.08);
            expect(steer(new RiderGuard(), 0, 30) * closed).toBeLessThan(-0.05);
            const guard = new RiderGuard();
            expect(steer(guard, closed * 0.5, 30)).toBe(closed * 0.5);
            expect(guard.entered).toBe(site);
            // (the road's own edge still holds in there)
            put(closed * (at.width / 2 - 0.4), closed * 0.1);
            expect(steer(guard, closed * 0.5, 30) * closed).toBeLessThan(0.4);
            // At a diversion the closed road leads on over the edge of the ride
            const corner = { s: s0, x: at.x, z: at.z, diversion: true, waits: false, plan: {} };
            env.roadworks = { siteAt: () => null, pilotLane: (s, own) => own, diversions: [corner] };
            put(closed * (at.width / 2 - 0.3), closed * 0.1);
            expect(steer(new RiderGuard(), 0, 30) * closed).toBeLessThan(-0.05);
            expect(steer(new RiderGuard(), closed * 0.5, 30)).toBe(closed * 0.5);
            // and with no works there the edge holds against the same steer
            env.roadworks = { siteAt: () => null, pilotLane: (s, own) => own, diversions: [] };
            expect(steer(new RiderGuard(), closed * 0.5, 30) * closed).toBeLessThan(0.4);
        } finally { env.roadworks = was; }
    });

    test('with any other mode nothing is changed', () => {
        for (const mode of RiderModes.MODES.filter(m => !m.guard)) {
            RiderModes.set(mode.id);
            const input = { steer: 1, throttle: 1, brake: 0, wheelie: 1 };
            expect(new RiderGuard().step(middle(40), input, DT)).toEqual({ steer: 1, throttle: 1, brake: 0, wheelie: 1 });
        }
    });
});
