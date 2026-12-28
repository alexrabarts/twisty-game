/**
 * @jest-environment node
 */
// Every leg's start (LegStart; .agent/system/world.md, "A leg starts in a bay"). The owner, 2026-11-27: "when beginning
// leg 2 i'm immediately sent into the verge, causing me to crash. let's start in the car park but pointing towards the
// road straight."
//
// For each stage: a leg whose start stop opens onto the ride starts parked in one of its bays, on the area, facing the
// way out; any other starts on the ride at the start line, along it. Then a rider holds the throttle with the bars
// straight until the bike is on the carriageway, and from there follows its own lane, for 10 s: no crash, never on the
// land (the off-road run-off), and on the carriageway within the 10 s. The clock starts when the bike moves off
// (LegStart.movedOff). A yard that lies across the road is ridden out of at the pace of a turn. How much longer or shorter the ride from a bay takes than the ride from the start line did, to
// the same place on the ride, is printed for each leg with a bay.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor, TOUR_STAGES } from '../helpers/world-stages.js';

const log = [];
const game = loadGame(undefined, log);
const { THREE, WorldEnvironment, Vehicle, LegStart, StopArea, EndShot, CHARACTERS } = game;
const DT = 1 / 60, G = 9.81, RIDE_S = 10;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

async function stage(id) {
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    return env;
}

// The ride out: bars straight on full throttle until the bike is on the carriageway, then the lane followed by pure
// pursuit at a pace the bends allow (tests/helpers/world-rider.js's pilot). The first fault, or a clean ride
async function rideOut(env, start, untilS = Infinity, most = RIDE_S) {
    const route = env.route, world = env.physics;
    const v = new Vehicle(new THREE.Scene());
    v.environment = env;
    v.position.set(start.x, start.y, start.z);
    v.yawAngle = start.heading;
    // (as the game puts it down: parked in a bay, else the world's rolling start, the Vehicle's own speed)
    if (start.inBay) v.speed = 0;
    v.findNearestRoadSegment();
    const keep = game.Route.keepRight(1);
    const aim = {};
    let joined = false, line = null, settled = null;
    const trace = [];
    for (let tick = 0; tick < most / DT; tick++) {
        const p = v.projection;
        const on = p.index >= 0 && Math.abs(p.lateral) <= p.width / 2;
        if (on) joined = true;
        let steer = 0, throttle = 1, brake = 0;
        // (a bay that faces the road across it: the rider comes to it at the pace of a turn)
        if (start.turns && !joined) throttle = v.speed < 5 ? 1 : 0;
        if (joined) {
            const s = p.s;
            if (settled === null || Math.abs(s - settled) > 100) { await env.streamer.settle({ x: v.position.x, z: v.position.z }, s); settled = s; }
            const reach = Math.max(5, Math.min(30, 3 + 0.7 * v.speed));
            route.sample(s + reach, aim);
            const lane = keep * aim.width / 4;
            const tx = aim.x + Math.cos(aim.heading) * lane, tz = aim.z - Math.sin(aim.heading) * lane;
            const err = wrap(Math.atan2(tx - v.position.x, tz - v.position.z) - v.yawAngle);
            const capTan = Math.tan(v.worldPhysics.leanCapDeg * Math.PI / 180);
            const most = Math.min(1 / world.radiusFloor, G * capTan / Math.max(1, v.speed * v.speed));
            const wanted = Math.max(-most, Math.min(most, 2 * Math.sin(err) / reach));
            const lean = -Math.sign(wanted) * Math.atan(v.speed * v.speed * Math.abs(wanted) / G);
            steer = Math.max(-1, Math.min(1, (v.leanAngle - lean) * 8));
            // (a pace the tightest bend in the next 60 m allows at 0.7 of the lean cap)
            let curve = 0;
            for (let d = 0; d <= 60; d += 4) curve = Math.max(curve, Math.abs(route.curvatureAt(s + d, 6)));
            const pace = Math.min(start.turns && Math.abs(err) > 0.3 ? 5 : 16, curve > 1e-4 ? Math.sqrt(0.7 * G * capTan / curve) : 16);
            throttle = v.speed < pace ? 1 : 0;
            brake = v.speed > pace + 1 ? 1 : 0;
        }
        v.update(DT, steer, throttle, brake, 0);
        const q = v.projection;
        if (tick % 15 === 0) trace.push([+(tick * DT).toFixed(2), +q.s.toFixed(1), +q.lateral.toFixed(2), +(q.width / 2).toFixed(2), +v.speed.toFixed(1)]);
        if (line === null && LegStart.joined(q)) line = +(tick * DT).toFixed(2);
        if (LegStart.joined(q) && q.s >= untilS) return { fault: null, line, joined, at: (tick + 1) * DT, trace };
        if (v.crashed) return { fault: `crashed (${log.filter(l => /CRASH/.test(l)).pop() || v.crashWhy})`, t: tick * DT, trace };
        if (v.runoff) return { fault: 'on the land', t: tick * DT, at: [q.s, q.lateral, q.width / 2], trace };
    }
    return { fault: null, line, joined, trace };
}

describe.each(stagesFor())('the start of %s', (id) => {
    test('a bay of a start stop beside the ride, facing the way out; else the start line; and a straight ride out is clean', async () => {
        const env = await stage(id);
        await LegStart.loadPrevious(env);
        let start = env.startPosition();
        await env.streamer.settle(start, env.startS);
        env.update(start, env.startS, null, Infinity);
        await env.streamer.settle(start, env.startS);
        // (chosen again on the land now in, as Game.initializeWorld does)
        env.legStartPose = undefined;
        env.legStartBays = undefined;
        start = env.startPosition();
        const found = LegStart.stopOf(env);
        // Where the leg before parks the player (StopScene: EndShot.bays for the whole group, the first bay the next leg
        // rides straightest out of where it rides on into this one, LegStart.endPlan): the start is that bay
        const before = TOUR_STAGES[TOUR_STAGES.indexOf(id) - 1];
        if (found && before) {
            const prev = await stage(before);
            const end = prev.stops.find(s => s.at === 'end');
            const at = { x: end.x, z: end.z };
            prev.update(at, end.s, null, Infinity);
            await prev.streamer.settle(at, end.s);
            const toward = EndShot.views(end, end.slots[0], (x, z) => prev.ground.groundY(x, z, null))[0] || null;
            // (as StopScene plans it: a bay for every rider, the player in the first the next leg rides straight out of)
            const { plan, player } = LegStart.endPlan(end, prev.route, CHARACTERS.length, toward);
            const parked = plan.bays[player];
            const gap = Math.hypot(parked.x - start.x, parked.z - start.z);
            console.log(`${id}: the leg before (${before}) parks the player at ${parked.x.toFixed(1)}, ${parked.z.toFixed(1)}; the start bay is ${gap.toFixed(2)} m from it`);
            expect([id, gap < 0.5]).toEqual([id, true]);
            prev.dispose && prev.dispose();
        }
        if (found) {
            // In a bay: a slot of the stop, on its area
            expect([id, start.inBay]).toEqual([id, true]);
            // (one of the stop's slots, as the end of the leg before parks its riders: EndShot.bays)
            expect([id, found.stop.slots.some(slot => Math.hypot(slot.x - start.x, slot.z - start.z) < 0.01)]).toEqual([id, true]);
            expect([id, found.area.holds(start.x, start.z)]).toEqual([id, true]);
            expect([id, start.joinS >= env.stage.from]).toEqual([id, true]);
        } else {
            const on = env.route.sample(env.startS, {});
            expect([id, !!start.inBay, Math.hypot(on.x - start.x, on.z - start.z) < 0.01, Math.abs(wrap(on.heading - start.heading)) < 1e-6]).toEqual([id, false, true, true]);
        }
        const ride = await rideOut(env, start);
        if (ride.fault) throw new Error(`${id}: ${ride.fault} at ${ride.t.toFixed(2)} s ${JSON.stringify(ride.at || '')}\n${JSON.stringify(ride.trace)}`);
        expect([id, ride.line !== null]).toEqual([id, true]);
        if (found) {
            // The same place on the ride, reached from the bay (from a stand) and from the start line (the start before
            // bays: a rolling start at the Vehicle's own speed)
            const to = start.joinS + 40;
            const bay = await rideOut(env, start, to, 40), line = await rideOut(env, env.route.sample(env.startS, {}), to, 40);
            console.log(`${id}: to s ${to.toFixed(0)} from the bay (slot ${start.slot}, ${Math.hypot(start.x - env.route.sample(start.joinS, {}).x, start.z - env.route.sample(start.joinS, {}).z).toFixed(0)} m out, joins at s ${start.joinS.toFixed(0)}) ${bay.at ? bay.at.toFixed(2) : bay.fault} s; from the line (s ${env.startS.toFixed(0)}) ${line.at ? line.at.toFixed(2) : line.fault} s; the bay adds ${bay.at && line.at ? (bay.at - line.at).toFixed(2) : '?'} s`);
        }
        env.dispose && env.dispose();
    }, 900000);
});

test('the clock starts when the bike moves off; the run and the guide where it is on the carriageway', () => {
    expect(LegStart.movedOff(0)).toBe(false);
    expect(LegStart.movedOff(0.5)).toBe(true);
    expect(LegStart.joined({ index: 3, s: 120, lateral: 1, width: 6 })).toBe(true);
    expect(LegStart.joined({ index: 3, s: 130, lateral: 4, width: 6 })).toBe(false);
    expect(LegStart.joined({ index: -1, s: 130, lateral: 0, width: 6 })).toBe(false);
    expect(typeof StopArea).toBe('function');
});
