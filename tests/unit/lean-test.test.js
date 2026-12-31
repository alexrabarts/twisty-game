/**
 * @jest-environment node
 */
// The handling test (js/world/leantest.js) and the change it tries (Vehicle.runningOff): a bike whose path runs off the
// road leans faster while its rider steers away from that edge. Held on the real Vehicle: it acts well before the edge,
// only for a rider who steers back, and the plain setting is the plain bike to the last bit
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, fakeData, allTiles, straight } from '../helpers/world-synthetic.js';

const DT = 1 / 60, HALF = 5;
const { THREE, Vehicle, WorldPhysics, WorldRoute, WorldGround, CHARACTERS, LeanTest } = loadGame();

// A bike on a straight 10 m road along +z, `out` radians off its direction toward the +lateral edge
function bike({ lateral = 0, out = 0, speed = 25, plain = true } = {}) {
    const route = new WorldRoute(samplesOf(straight(3000)), {});
    const ground = new WorldGround(route, fakeData({ tiles: allTiles(-1, 0, -1, 6), zone: x => (Math.abs(x) <= HALF ? 1 : 0) }));
    const v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], CHARACTERS[0].bikes[0], { model: false });
    v.environment = { physics: WorldPhysics, route, ground };
    v.position.set(lateral, 100, 40);
    v.yawAngle = out;
    v.speed = speed;
    v.findNearestRoadSegment();
    // (the plain bike; each test says which help it rides with)
    if (plain) v.saveLean = null;
    return v;
}
const steer = (v, u, ticks, on) => {
    if (on !== undefined) v.saveLean = { ...LeanTest.RULE, on };
    for (let i = 0; i < ticks; i++) v.updateWorldPhysics(DT, u);
    return v;
};
const store = () => { const kept = {}; return { getItem: k => kept[k] ?? null, setItem: (k, x) => { kept[k] = x; }, removeItem: k => { delete kept[k]; } }; };

describe('the help', () => {
    test('a bike that runs off leans faster, from the middle of the road, with the rider steering back', () => {
        expect(steer(bike({ out: 0.5 }), -1, 1, true).saveShare).toBeGreaterThan(0.5);
        const plain = steer(bike({ out: 0.5 }), -1, 8), helped = steer(bike({ out: 0.5 }), -1, 8, true);
        expect(helped.leanAngle).toBeGreaterThan(plain.leanAngle * 1.3);
    });

    test('it does nothing on a path that stays on the road, or for a rider who steers at the edge or not at all', () => {
        for (const [u, out] of [[-1, 0.02], [1, 0.35], [0, 0.35]]) {
            const v = steer(bike({ out }), u, 1, true);
            expect([u, out, v.saveShare]).toEqual([u, out, 0]);
        }
    });

    test('it works the same way toward the other edge', () => {
        const a = steer(bike({ out: 0.5 }), -1, 8, true), b = steer(bike({ out: -0.5 }), 1, 8, true);
        expect(b.leanAngle).toBeCloseTo(-a.leanAngle, 6);
    });

    test('the plain setting reads the trouble and leaves the bike as it is', () => {
        const plain = steer(bike({ out: 0.35 }), -1, 30), read = steer(bike({ out: 0.35 }), -1, 30, false);
        expect(read.leanAngle).toBe(plain.leanAngle);
        expect(read.yawAngle).toBe(plain.yawAngle);
    });
});

describe('a stick (Vehicle.steerByStick)', () => {
    const rate = (u, byStick, out = 0) => { const v = bike({ out, plain: false }); v.steerByStick = byStick; steer(v, u, 6); return v.leanVelocity; };

    test('leans the bike as fast as it is over, and full over as fast as a key ever does with the help', () => {
        const full = rate(-1, true), key = rate(-1, false), helped = rate(-1, false, 0.5);
        expect(full).toBeCloseTo(key * (1 + Vehicle.SAVE_LEAN.gain), 3);
        expect(helped).toBeGreaterThan(key * 1.3);
        expect(helped).toBeLessThanOrEqual(full + 1e-6);
        for (const share of [0.25, 0.5, 0.75]) expect(rate(-share, true)).toBeCloseTo(full * share, 1);
    });

    test('has the same answer wherever the bike is headed', () => {
        expect(rate(-0.5, true, 0.5)).toBeCloseTo(rate(-0.5, true), 1);
    });
});

describe('the calculated path (debug mode draws it: js/leanline.js)', () => {
    test('is where the bike goes: a second of riding ends beside it', () => {
        const v = bike({ out: 0.2 });
        v.savePath = { points: new Float32Array(64) };
        steer(v, 0, 1, false);
        const at = Math.round(0.96 / LeanTest.RULE.stepS) - 1, [x, z] = [v.savePath.points[at * 2], v.savePath.points[at * 2 + 1]];
        // (Vehicle.update moves the bike after the steering step)
        for (let i = 0; i < 57; i++) {
            steer(v, 0, 1);
            v.position.x += v.speed * Math.sin(v.yawAngle) * DT;
            v.position.z += v.speed * Math.cos(v.yawAngle) * DT;
            v.findNearestRoadSegment();
        }
        expect(Math.hypot(v.position.x - x, v.position.z - z)).toBeLessThan(1);
    });

    test('names the edge it runs off with the bars straight too, where no help is given', () => {
        const left = steer(bike({ out: 0.5 }), 0, 1, true), right = steer(bike({ out: -0.5 }), 0, 1, true), on = steer(bike(), 0, 1, true);
        expect([left.savePath.offLeft > 0.5, left.savePath.offRight]).toEqual([true, 0]);
        expect([right.savePath.offRight > 0.5, right.savePath.offLeft]).toEqual([true, 0]);
        expect([on.savePath.offLeft, on.savePath.offRight]).toEqual([0, 0]);
        expect([left.saveTimes, right.saveTimes]).toEqual([1, 1]);
    });
});

describe('every ride', () => {
    test('has the faster lean, with no test and no debug line', () => {
        const v = steer(bike({ out: 0.5, plain: false }), -1, 1);
        expect(v.saveLean).toBe(Vehicle.SAVE_LEAN);
        expect(Vehicle.SAVE_LEAN.on).toBe(true);
        expect(v.saveTimes).toBeGreaterThan(1.4);
    });
});

describe('outside and inside', () => {
    test('only a path over the edge outside the turn is running wide', () => {
        // Off toward +lateral: steering back (-1) it runs wide, steering on toward that edge (+1) it cuts the inside
        const wide = steer(bike({ out: 0.5 }), -1, 1, true), cut = steer(bike({ out: 0.5 }), 1, 1, true);
        expect(wide.saveOut).toBeGreaterThan(0.5);
        expect(wide.saveTimes).toBeGreaterThan(1.4);
        expect(cut.savePath.offLeft).toBeGreaterThan(0.5);
        expect([cut.saveOut, cut.saveTimes]).toEqual([0, 1]);
    });

    test('a bend held too tight on a straight road is the inside, whichever way it goes', () => {
        for (const u of [-1, 1]) {
            const v = steer(bike(), u, 20, true);
            expect(Math.max(v.savePath.offLeft, v.savePath.offRight)).toBeGreaterThan(0.5);
            expect([v.saveOut, v.saveTimes]).toEqual([0, 1]);
        }
    });

    test('with the bars straight the lean says which edge is the outside', () => {
        const v = bike({ out: 0.5 });
        v.leanAngle = 0.2;
        expect(steer(v, 0, 1, true).saveOut).toBeGreaterThan(0.5);
        expect(v.saveTimes).toBe(1);
    });
});

describe('the test', () => {
    const at = (s, more = {}) => ({ projection: { s }, leanAngle: 0, speed: 20, runoff: null, crashed: false, saveCall: 0, ...more });

    test('starts from the address, is kept, and ends from the address', () => {
        const kept = store();
        expect(LeanTest.open(null, kept)).toBe(null);
        const one = LeanTest.open('lean', kept, () => 0.2);
        expect(LeanTest.open(null, kept).state).toEqual(one.state);
        expect(LeanTest.open('off', kept)).toBe(null);
        expect(LeanTest.open(null, kept)).toBe(null);
    });

    test('both settings get every kilometre of the road, one ride each, and one of the two helps', () => {
        const t = LeanTest.open('lean', store());
        t.ride();
        const first = [0, 1, 2, 3].map(k => t.settingAt(k * 1000 + 500));
        t.ride();
        const next = [0, 1, 2, 3].map(k => t.settingAt(k * 1000 + 500));
        expect(first.map((k, i) => k + next[i])).toEqual([1, 1, 1, 1]);
        const helps = [500, 1500].map(s => { t.clearRide(); const v = at(s); t.before(v); return v.saveLean.on; });
        expect(helps.sort()).toEqual([false, true]);
    });

    test('the setting does not change in a bend', () => {
        const t = LeanTest.open('lean', store());
        t.before(at(900));
        const was = t.setting;
        t.before(at(1100, { leanAngle: 0.5 }));
        expect(t.setting).toBe(was);
        t.before(at(1100));
        expect(t.setting).toBe(1 - was);
    });

    test('a close call is counted once, and lost when the bike leaves the road after it', () => {
        const t = LeanTest.open('lean', store());
        t.before(at(500));
        const c = t.state.counts[t.setting], run = (v, ticks) => { for (let i = 0; i < ticks; i++) t.after(v, DT); };
        run(at(500, { saveCall: 0.8 }), 40);
        run(at(500), 60);
        expect([c.asked, c.lost]).toEqual([1, 0]);
        run(at(500, { saveCall: 0.8 }), 20);
        run(at(500, { runoff: {} }), 20);
        expect([c.asked, c.lost, c.off]).toEqual([2, 1, 1]);
        run(at(500, { crashed: true }), 20);
        expect(c.crashes).toBe(1);
        expect(c.metres).toBeCloseTo(20 * 140 / 60, 0);
    });
});
