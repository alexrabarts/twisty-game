/**
 * @jest-environment node
 */
// The scene at a leg's end stop (js/world/stopscene.js, js/world/endshot.js), without a page: the bars' size, the stop
// of a stage, who comes in, the bays, each rider's ride into its bay, the camera's one shot, the composed view, the
// card, a skip, and the tables a new stop or rider needs. tests/unit/world-end-shot.test.js rides into every leg's end.
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadScript, realThree } from '../helpers/load-game.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const THREE = realThree();
// (with the physics the scene rides its bikes by: LanePilot on a Vehicle)
// How far over the planned pace the physics' bike may ride (its throttle and brake follow the pace, as a rider's do)
const SPEED_OVER_MS = 0.3;
// How near its bay a bike parks by the physics (EndShot.TUNING snapM, snapDeg)
const PARK = { m: 0.3 + 1e-6, rad: 6 * Math.PI / 180 + 1e-6 };
const { EndShot, StopScene, CHARACTERS } = new Function('THREE', 'document', `${loadScript('world/physics.js')}\n${loadScript('vehicle.js')}\n${loadScript('world/endshot.js')}\n${loadScript('world/lanepilot.js')}\n${loadScript('world/stopscene.js')}\nreturn { EndShot, StopScene, CHARACTERS };`)(THREE, { createElement: () => ({ getContext: () => null }) });

// A straight ride north along +z, 10 m wide, and a stop beside it at s 500 with its slots in a row 20 m out
const route = { sample(s, out) { out.x = 0; out.z = s; out.y = 0; out.heading = 0; out.width = 10; return out; } };
const stop = {
    id: 'a-end', kind: 'lookout', stage: 'a', at: 'end', s: 500, side: 1, access: 'direct', x: 20, z: 510,
    ring: [[10, 495], [30, 495], [30, 525], [10, 525], [10, 495]], path: [[0, 500]],
    slots: [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: 20, z: 502 + k * 2.2, heading: Math.PI / 2 })),
    plane: { y: 100, gx: 0, gz: 0 }, view: Math.PI / 2
};
const flat = () => 100;
// (the streamer's bike reach, for the held view's: WorldStreamer.BIKE_TILE_M)
const WorldStreamerLike = { BIKE_TILE_M: 900 };

describe('the bars', () => {
    test('as near 2.39:1 as the screen gives, at most BAR_MOST of its height', () => {
        expect(StopScene.barPx(1920, 1080)).toBe(Math.round(1080 * StopScene.BAR_MOST));
        expect(StopScene.barPx(2560, 1080)).toBe(Math.round((1080 - 2560 / StopScene.ASPECT) / 2));
        expect(StopScene.barPx(3000, 1000)).toBe(0);
        expect(StopScene.barPx(390, 844)).toBe(Math.round(844 * StopScene.BAR_MOST));
    });
});

describe('the vehicles parked at a stop', () => {
    const van = { x: 0, y: 0, z: 10, heading: 0, along: 5, across: 2, high: 2.4 };

    test('one on the line of sight covers it, one beside or under it does not', () => {
        expect(EndShot.carOn(van, { x: 0, y: 1.5, z: 0 }, { x: 0, y: 1, z: 20 })).toBe(true);
        expect(EndShot.carOn(van, { x: 0, y: 6, z: 0 }, { x: 0, y: 4, z: 20 })).toBe(false);
        expect(EndShot.carOn(van, { x: 3, y: 1.5, z: 0 }, { x: 3, y: 1, z: 20 })).toBe(false);
        expect(EndShot.carOn({ ...van, heading: Math.PI / 2 }, { x: 2, y: 1.5, z: 0 }, { x: 2, y: 1, z: 20 })).toBe(true);
    });

    test('one near the lens counts only in the picture and within reach', () => {
        const eye = { x: 0, y: 2, z: 0 }, near = (yaw, reach) => EndShot.carsNear([van], eye, yaw, 0, 50, 16 / 9, 0.76, reach);
        expect(near(Math.PI, 15)).toBe(true);
        expect(near(0, 15)).toBe(false);
        expect(near(Math.PI, 8)).toBe(false);
    });
});

describe('the way round the group', () => {
    const about = { x: 0, y: 1, z: 0 }, a = { x: 0, y: 4, z: -9 }, b = { x: 1, y: 3, z: 12 };

    test('it starts and ends at its two places and keeps ringM off the group', () => {
        for (const dir of [1, -1]) {
            const ring = { about, dir, arcM: 2 }, at = u => EndShot.ringPlace(a, b, ring, u);
            for (const [p, q] of [[at(0), a], [at(1), b]]) for (const k of ['x', 'y', 'z']) expect(p[k]).toBeCloseTo(q[k], 6);
            for (let u = 0; u <= 1; u += 0.02) expect(Math.hypot(at(u).x, at(u).z)).toBeGreaterThan(EndShot.TUNING.ringM);
            expect(Math.sign(at(0.5).x)).toBe(-dir);
        }
    });

    test('it goes by the side with no house in the way, and not at all between two', () => {
        // (a wall from (x, 0) out to (3x, 0), 30 m high: EndShot.faceShare's nine numbers)
        const wall = x => [x, 0, 3 * x, 0, 30, 30, -1, -1, 0], faces = (...rows) => ({ data: Float64Array.from(rows.flat()), count: rows.length });
        const bays = [{ x: 0, z: 0 }], ground = () => 0;
        const right = StopScene.ringOf(a, b, bays, ground, faces(wall(-5), wall(-25))), left = StopScene.ringOf(a, b, bays, ground, faces(wall(5), wall(25)));
        expect(Math.sign(EndShot.ringPlace(a, b, right, 0.5).x)).toBe(1);
        expect(Math.sign(EndShot.ringPlace(a, b, left, 0.5).x)).toBe(-1);
        expect(StopScene.ringOf(a, b, bays, ground, faces(wall(-5), wall(5)))).toBeNull();
    });
});

// Two bikes ({x, z, heading}, 2.2 by 0.8 m) overlap in plan
function overlap(a, b) {
    const half = [1.1, 0.4];
    const corners = p => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => [p.x + Math.sin(p.heading) * u * half[0] + Math.cos(p.heading) * v * half[1], p.z + Math.cos(p.heading) * u * half[0] - Math.sin(p.heading) * v * half[1]]);
    const ca = corners(a), cb = corners(b);
    for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
        const pa = ca.map(([x, z]) => x * Math.sin(h) + z * Math.cos(h)), pb = cb.map(([x, z]) => x * Math.sin(h) + z * Math.cos(h));
        if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
    return true;
}

const forward = c => [-Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch)];
const turnDeg = (a, b) => { const p = forward(a), q = forward(b); return Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) * 180 / Math.PI; };

// The player at the line 60 m before the turn-in at 18 m/s, its chase camera 6 m behind and 3 m over it, and the group
// behind it at `gaps` metres
const chase = { offset: { x: 0, y: 3, z: -6 }, yaw: Math.PI, pitch: -0.15, roll: 0.03, fov: 72 };
const ridersOf = (gaps, s = 440) => [
    { bike: { character: { id: 'player' } }, s, player: true, at: { x: -2.5, z: s }, speed: 18, yaw: 0, lean: 0.04 },
    ...gaps.map((g, k) => ({ bike: { character: { id: `r${k}` } }, s: s - g, at: { x: -2.5 + (k % 2 ? 0.8 : -0.8), z: s - g }, speed: 14, yaw: 0, lean: 0 }))
];

describe('the scene', () => {
    test('a stage with a stop at its end has it; one without, or the whole ride, has none', () => {
        expect(StopScene.stopAt({ stage: { id: 'a' }, stops: [stop] })).toBe(stop);
        expect(StopScene.stopAt({ stage: { id: 'b' }, stops: [stop] })).toBeNull();
        expect(StopScene.stopAt({ stage: null, stops: [stop] })).toBeNull();
    });

    // The owner: "hopefully with the others if they've kept up". Kept up: behind the player at the line within keepM
    // and keepS of its own pace, or ahead of it and not far past the turn-in
    test('the riders that kept up come in; the ones far behind or far past the stop do not', () => {
        const T = EndShot.TUNING;
        const player = { s: 440, speed: 18 };
        const kept = EndShot.keep(stop, player, [
            { s: 430, speed: 14 }, { s: 440 - 250, speed: 14 }, { s: 440 - 290, speed: 14 }, { s: 440 - 310, speed: 20 },
            { s: 440 - 150, speed: 5 }, { s: 470, speed: 14 }, { s: stop.s + T.aheadPastM + 10, speed: 14 }, { s: NaN, speed: 0 }
        ]);
        // (290 m at 14 m/s is 21 s: not kept; 150 m at 5 m/s is 30 s, but keepLeastMs counts it at 8 m/s: 19 s)
        expect(kept).toEqual([true, true, false, false, true, true, false, false]);
        const scene = new StopScene({ stop, route, riders: ridersOf([15, 30, 600]), ground: flat });
        expect(scene.riders.length).toBe(3);
        expect(scene.left.map(r => r.bike.character.id)).toEqual(['r2']);
    });

    // The bays are the stop's own slots (manifest.stops[].slots, the table the next leg's start reads), a tidy row,
    // faced toward the view where the area has room behind the row for the aisle
    test('the bays: a row of the stop\'s slots side by side, faced to the view, filled from the far end of the aisle', () => {
        const plan = EndShot.bays(stop, 5, { x: 1, z: 0 });
        expect(plan.fallback).toBe(false);
        expect(plan.bays).toHaveLength(5);
        for (const b of plan.bays) {
            expect(stop.slots.some(s => s.x === b.x && s.z === b.z)).toBe(true);
            // (the view lies +x: the bikes face it, each turned 30 degrees toward the way along the aisle, +z, or square
            // to the row where the aisle gives no room for the turn's arc)
            const off = Math.abs(EndShot.turn(Math.PI / 2, b.heading));
            expect(off < 1e-6 || Math.abs(off - Math.PI / 6) < 1e-6).toBe(true);
            if (off > 1e-6) expect(Math.cos(b.heading)).toBeGreaterThan(0);
        }
        const zs = plan.bays.map(b => b.z).sort((a, b) => a - b);
        for (let k = 1; k < zs.length; k++) expect(zs[k] - zs[k - 1]).toBeCloseTo(2.2, 6);
        // (the way in reaches the aisle at its z 500 end: the first to come takes the far bay)
        expect(plan.bays[0].z).toBe(Math.max(...zs));
        // Every way into a bay is inside the area by marginM from where it meets the aisle
        plan.bays.forEach((b, k) => expect(EndShot.within(stop.ring, plan.approach(k).slice(1), EndShot.TUNING.marginM)).toBe(true));
        // A view the other way turns the bikes round
        expect(Math.sin(EndShot.bays(stop, 5, { x: -1, z: 0 }).bays[0].heading)).toBeLessThan(-Math.cos(Math.PI / 6) + 1e-6);
    });

    test('every rider rides in from its own place, parks in its bay facing its way, and no two bikes overlap', () => {
        const scene = new StopScene({ stop, route, riders: ridersOf([12, 25, 40, 70]), ground: flat });
        expect(scene.riders).toHaveLength(5);
        const player = scene.riders[scene.playerIndex];
        // (from its own place at the speed it crossed the line)
        const first = scene.step(0).riders[scene.playerIndex];
        expect(first.x).toBeCloseTo(-2.5, 6);
        expect(first.z).toBeCloseTo(440, 6);
        expect(first.speed).toBeCloseTo(18, 6);
        let prev = scene.step(0).riders, worstStep = 0;
        while (scene.t < scene.cardAt + 0.5) {
            const frame = scene.step(1 / 60);
            const bikes = frame.riders;
            for (let i = 0; i < bikes.length; i++) {
                worstStep = Math.max(worstStep, Math.hypot(bikes[i].x - prev[i].x, bikes[i].z - prev[i].z));
                for (let j = i + 1; j < bikes.length; j++) expect({ t: scene.t, i, j, overlap: overlap(bikes[i], bikes[j]) }).toEqual({ t: scene.t, i, j, overlap: false });
            }
            prev = bikes;
        }
        // (no bike jumps: no more than its own speed's worth in a frame)
        expect(worstStep).toBeLessThan(18 / 60 + 1e-6);
        const end = scene.step(0).riders;
        scene.riders.forEach((r, k) => {
            expect(end[k].parked).toBe(true);
            expect(end[k].stand).toBe(true);
            expect(end[k].speed).toBe(0);
            // (as the physics parks it: within snapM and snapDeg of its bay, EndShot.rideByPhysics)
            expect(Math.hypot(end[k].x - r.slot.x, end[k].z - r.slot.z)).toBeLessThanOrEqual(PARK.m);
            expect(Math.abs(EndShot.turn(end[k].heading, r.slot.heading))).toBeLessThanOrEqual(PARK.rad);
        });
        // The player at the group's pace once eased down from the line, and calm over the last calmLastM into its bay
        const T = EndShot.TUNING;
        const way = scene.riders[scene.playerIndex].way;
        for (let t = 4; t < scene.playerParkedS; t += 0.25) {
            const at = EndShot.trackAt(scene.ride, scene.playerIndex, t);
            // (the physics rides the pace: its throttle and brake hold it within SPEED_OVER_MS)
            expect(at.speed).toBeLessThanOrEqual(T.fastMs + SPEED_OVER_MS);
            if (way.length - at.m <= T.calmLastM) expect(at.speed).toBeLessThanOrEqual(T.calmMs + SPEED_OVER_MS);
        }
        expect(player.slot).toBe(scene.plan.bays[scene.playerIndex]);
    });

    // The owner: "position the camera for the great view all in one smooth, continuous camera shot"
    test('a way in that leaves the asphalt is led round on it, and over a verge only where no asphalt joins', () => {
        const inside = (x, z, r, room) => x >= r[0] + room && x <= r[1] - room && z >= r[2] + room && z <= r[3] - room;
        const asphalt = (...rects) => (x, z, room = 0) => rects.some(r => inside(x, z, r, room));
        const off = (way, paved) => {
            let most = 0;
            for (let i = 1; i < way.length; i++) for (let k = 0; k <= 10; k++) if (!paved(way[i - 1].x + (way[i].x - way[i - 1].x) * k / 10, way[i - 1].z + (way[i].z - way[i - 1].z) * k / 10)) most += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z) / 11;
            return most;
        };
        const road = [-5, 5, 0, 100], lot = [20, 40, 40, 90];
        const pts = [...Array(26).keys()].map(k => ({ x: 0, z: k, s: k })).concat({ x: 30, z: 80, s: 26 });
        // (a lane at the lot's far end: the straight line to the bay crosses 15 m of verge, the lane none)
        const joined = asphalt(road, lot, [0, 25, 80, 88]);
        expect(off(pts, joined)).toBeGreaterThan(10);
        const way = EndShot.pavedWay(pts, joined, () => true);
        expect(off(way, joined)).toBe(0);
        expect(way[0]).toMatchObject({ x: 0, z: 0 });
        expect(way[way.length - 1]).toMatchObject({ x: 30, z: 80 });
        // (no lane: the verge is crossed square, at its own width)
        const apart = asphalt(road, lot), crossed = off(EndShot.pavedWay(pts, apart, () => true), apart);
        expect(crossed).toBeGreaterThan(10);
        expect(crossed).toBeLessThan(18);
        // (a way that stays on asphalt is ridden as it is)
        const kept = pts.slice(0, 20);
        expect(EndShot.pavedWay(kept, joined, () => true)).toBe(kept);
    });

    // The owner, 2026-12-31: "the cut scene took the bike the wrong path here" (Lauterbrunnen: down a side street that
    // does not join the lot, back up it and round by the main road)
    test('a way led down a street that ends short of the lot goes by the road instead, and a turn in the road stays one', () => {
        const inside = (x, z, r, room) => x >= r[0] + room && x <= r[1] - room && z >= r[2] + room && z <= r[3] - room;
        const rects = [[-5, 5, 0, 140], [5, 40, 40, 50], [5, 40, 100, 130]];
        const paved = (x, z, room = 0) => rects.some(r => inside(x, z, r, room)) || (Math.abs(x) < 5.5 && Math.abs(x) > 4 && ((z > 42 && z < 48) || (z > 102 && z < 128)));
        const pts = [...Array(23).keys()].map(k => ({ x: -2, z: k * 2, s: k * 2 })).concat([{ x: 8, z: 45, s: 44 }, { x: 34, z: 45, s: 44 }, { x: 34, z: 115, s: 44 }]);
        const way = EndShot.pavedWay(pts, paved, () => true);
        const length = way.reduce((m, p, i) => (i ? m + Math.hypot(p.x - way[i - 1].x, p.z - way[i - 1].z) : 0), 0);
        expect(way[way.length - 1]).toMatchObject({ x: 34, z: 115 });
        expect(way.some(p => p.x > 8 && p.z < 90)).toBe(false);
        expect(length).toBeLessThan(170);
        // (out along one lane and back along the other: nothing is cut across)
        const turn = [];
        for (let z = 0; z <= 60; z += 2) turn.push({ x: -2, z, s: z });
        for (let z = 60; z >= 0; z -= 2) turn.push({ x: 2, z, s: z });
        expect(EndShot.shortened(turn, paved, () => true)).toHaveLength(turn.length);
    });

    test('the camera: the chase camera at the line, the ride in behind the player, the crane to the view, no jump, then still', () => {
        const scene = new StopScene({ stop, route, riders: ridersOf([15, 30]), ground: flat, camera: chase, aspect: 16 / 9 });
        const first = scene.step(0).camera;
        expect(first.eye.x).toBeCloseTo(-2.5 + chase.offset.x, 9);
        expect(first.eye.y).toBeCloseTo(100 + chase.offset.y, 6);
        expect(first.eye.z).toBeCloseTo(440 + chase.offset.z, 9);
        expect(first.yaw).toBeCloseTo(chase.yaw, 9);
        expect(first.pitch).toBeCloseTo(chase.pitch, 9);
        expect(first.fov).toBeCloseTo(chase.fov, 9);
        expect(scene.craneAt).toBeGreaterThan(EndShot.TUNING.joinS);
        expect(scene.cardAt).toBeGreaterThanOrEqual(scene.flyS + EndShot.TUNING.holdFirstS);
        let prev = first, held = null, inView = 0, frames = 0;
        while (scene.t < scene.cardAt + 1) {
            const frame = scene.step(1 / 60), c = frame.camera;
            expect(Math.hypot(c.eye.x - prev.eye.x, c.eye.y - prev.eye.y, c.eye.z - prev.eye.z)).toBeLessThan(0.6);
            expect(turnDeg(prev, c)).toBeLessThan(1.5);
            expect(Math.abs(c.fov - prev.fov)).toBeLessThan(0.2);
            expect(c.eye.y).toBeGreaterThan(100.3);
            // (following the ride in, the player's bike is in the picture)
            if (scene.t > 1 && scene.t < scene.craneAt) {
                const bike = frame.riders[scene.playerIndex];
                const q = EndShot.project(c.eye, c.yaw, c.pitch, c.fov, 16 / 9, { x: bike.x, y: 100.8, z: bike.z });
                frames++;
                if (q && Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.9) inView++;
            }
            if (frame.held) {
                if (held) expect([c.eye.x, c.eye.y, c.eye.z, c.yaw, c.pitch]).toEqual([held.eye.x, held.eye.y, held.eye.z, held.yaw, held.pitch]);
                else held = c;
                expect(frame.card).toBe(scene.t >= scene.cardAt);
            } else expect(frame.card).toBe(false);
            prev = c;
        }
        expect(inView).toBe(frames);
        expect(held.eye).toEqual(scene.hold.eye);
    });

    // The held view's search runs before the line (StopScene.prepare, Game.prepareEndShot): in one go at the line it
    // stalled the game 0.5 to 1 s. The view is the same in slices as in one go, whoever kept up, and a search not done
    // by the line is done in the fly-in's frames before the crane starts
    test('the held view searched ahead in slices is the view searched in one go, and one not done by the line settles before the crane', () => {
        const once = new StopScene({ stop, route, riders: ridersOf([15, 30]), ground: flat, camera: chase, aspect: 16 / 9 });
        const alone = new StopScene({ stop, route, riders: ridersOf([]), ground: flat, camera: chase, aspect: 16 / 9 });
        expect(alone.hold).toEqual(once.hold);
        const ahead = StopScene.prepare({ stop, route, ground: flat, aspect: 16 / 9 });
        let slices = 0;
        while (!ahead.step(0)) slices++;
        expect(slices).toBeGreaterThan(5);
        expect(ahead.hold).toEqual(once.hold);
        const taken = new StopScene({ stop, route, riders: ridersOf([15, 30]), ground: flat, camera: chase, aspect: 16 / 9, search: ahead, defer: true });
        expect(taken.search).toBe(ahead);
        expect(taken.holdReady).toBe(true);
        // (another screen's search is not taken)
        expect(new StopScene({ stop, route, riders: ridersOf([15]), ground: flat, camera: chase, aspect: 4 / 3, search: ahead, defer: true }).search).not.toBe(ahead);
        // Not done by the line: the scene starts on the fallback hold and the search goes on a slice a frame
        const late = StopScene.prepare({ stop, route, ground: flat, aspect: 16 / 9 });
        late.step(0);
        const scene = new StopScene({ stop, route, riders: ridersOf([15, 30]), ground: flat, camera: chase, aspect: 16 / 9, search: late, defer: true });
        expect(scene.holdReady).toBe(false);
        let readyAt = null;
        while (scene.t < scene.cardAt + 0.5) {
            scene.step(1 / 60);
            if (scene.holdReady && readyAt === null) readyAt = scene.t;
        }
        expect(readyAt).not.toBeNull();
        expect(readyAt).toBeLessThanOrEqual(scene.craneAt);
        expect(scene.hold).toEqual(once.hold);
        expect(scene.flyS).toBeCloseTo(once.flyS, 9);
    });

    // The view: the parked bikes and riders in the foreground lower third, to one side (the card comes up on the
    // other), the view beyond, whichever way the row of bays runs
    test('the composed view holds every bike and rider low in the picture, to one side, on any row and screen', () => {
        for (let turn = 0; turn < 360; turn += 30) {
            const a = turn * Math.PI / 180;
            const slots = [0, 1, -1, 2, -2, 3, -3, 4].map(k => ({ x: 20 + Math.sin(a) * k * 2.2, z: 510 + Math.cos(a) * k * 2.2, heading: a + Math.PI / 2 }));
            const ring = [[-14, -14], [14, -14], [14, 14], [-14, 14], [-14, -14]].map(([x, z]) => [20 + x, 510 + z]);
            const park = { ...stop, id: 'c-end', kind: 'carpark', slots, ring, path: [[0, 500]] };
            for (const aspect of [16 / 9, 4 / 3]) {
                const plan = EndShot.bays(park, 6, null);
                const hold = EndShot.compose(park, plan.bays, flat, aspect);
                expect({ turn, aspect, composed: !!hold }).toEqual({ turn, aspect, composed: true });
                const ys = [];
                for (const b of plan.bays) for (const along of [-1.1, 1.1]) for (const up of [0, 1.2]) {
                    const q = EndShot.project(hold.eye, hold.yaw, hold.pitch, hold.fov, aspect, { x: b.x + Math.sin(b.heading) * along, y: 100 + up, z: b.z + Math.cos(b.heading) * along });
                    expect({ turn, aspect, inside: !!q && Math.abs(q.x) <= 0.95 && q.y >= -0.76 && q.y <= 0.1 }).toEqual({ turn, aspect, inside: true });
                    expect(q.x * hold.side).toBeGreaterThan(-0.09);
                    ys.push(q.y);
                }
                // (low in the picture: their middle in the lower third)
                expect(ys.reduce((n, y) => n + y, 0) / ys.length).toBeLessThan(-1 / 3 + 0.1);
                expect(hold.pitch).toBeGreaterThanOrEqual(EndShot.TUNING.pitchLeastDeg * Math.PI / 180 - 1e-9);
            }
        }
    });

    // The owner at the lookout over Airolo: "this view should be a bit higher so we can see the town below". Where the land
    // falls away in the view, the eye stands higher and looks down on the town in the valley, the bikes still low
    test('a view down a valley stands higher and holds the town below in sight, the bikes low in the picture', () => {
        // (the land falls 400 m from 60 m past the bays on +x, to a town 1.5 km out)
        const valley = (x, z) => (x < 60 ? 100 : x < 600 ? 100 - (x - 60) * 0.74 : -300);
        const houses = [];
        for (let i = 0; i < 30; i++) houses.push({ x: 1500 + (i % 6) * 30, z: 510 + Math.floor(i / 6) * 30 - 60 });
        const plan = EndShot.bays(stop, 5, { x: 1, z: 0 });
        const hold = EndShot.compose(stop, plan.bays, valley, 16 / 9, null, 0.76, houses);
        expect(hold.town).toBeTruthy();
        expect(hold.town.houses).toBeGreaterThanOrEqual(EndShot.TUNING.townLeast);
        // (higher than a level view stands, and pitched down)
        expect(hold.eye.y - 100).toBeGreaterThanOrEqual(EndShot.TUNING.valleyHeights[0] - 1e-9);
        expect(hold.pitch).toBeLessThan(0);
        expect(EndShot.townSeen(hold.eye, hold.yaw, hold.pitch, hold.fov, 16 / 9, EndShot.valleyOf({ x: 1, z: 0 }, { x: 20, z: 510 }, 100, valley, houses), valley)).toBe(true);
        let sum = 0, n = 0;
        for (const b of plan.bays) for (const up of [0, 1.2]) {
            const q = EndShot.project(hold.eye, hold.yaw, hold.pitch, hold.fov, 16 / 9, { x: b.x, y: 100 + up, z: b.z });
            expect(Math.abs(q.x)).toBeLessThanOrEqual(1);
            expect(q.y).toBeGreaterThanOrEqual(-0.76);
            sum += q.y; n++;
        }
        expect(sum / n).toBeLessThanOrEqual(EndShot.TUNING.groupMostY + 0.05);
        // On level land there is no valley, and the view is the level one
        expect(EndShot.valleyOf({ x: 1, z: 0 }, { x: 20, z: 510 }, 100, flat, houses)).toBeNull();
        expect(EndShot.compose(stop, plan.bays, flat, 16 / 9, null, 0.76, houses).town).toBeNull();
    });

    test('a view blocked by a wall in front of the bays is not taken', () => {
        const plan = EndShot.bays(stop, 4, { x: 1, z: 0 });
        const open = EndShot.compose(stop, plan.bays, flat);
        // A wall 12 m high across the composed view's line to the bays
        const mx = plan.bays.reduce((n, b) => n + b.x, 0) / plan.bays.length, mz = plan.bays.reduce((n, b) => n + b.z, 0) / plan.bays.length;
        const ex = (open.eye.x + mx) / 2, ez = (open.eye.z + mz) / 2, dx = mz - open.eye.z, dz = -(mx - open.eye.x), l = Math.hypot(dx, dz);
        const faces = { data: Float64Array.from([ex - dx / l * 30, ez - dz / l * 30, ex + dx / l * 30, ez + dz / l * 30, 112, 112, 90, 90, 0]), count: 1 };
        const other = EndShot.compose(stop, plan.bays, flat, 16 / 9, faces);
        expect(other).toBeTruthy();
        expect(Math.hypot(other.eye.x - open.eye.x, other.eye.z - open.eye.z)).toBeGreaterThan(1);
        for (const b of plan.bays) expect(EndShot.faceShare(faces, other.eye, { x: b.x, y: 100.9, z: b.z }, 0)).toBe(1);
    });

    // Traffic parks a rider that rides off the end of the stage out of sight: it finished first, and waits in its bay
    test('a rider out of sight ahead of the player at the line is parked in the furthest bay from the start', () => {
        const riders = ridersOf([15]);
        riders.push({ bike: { character: { id: 'first' } }, s: 470, at: { x: -2.5, z: 470 }, speed: 0, yaw: 0, lean: 0, hidden: true });
        const scene = new StopScene({ stop, route, riders, ground: flat, camera: chase });
        const k = scene.riders.findIndex(r => r.bike.character.id === 'first');
        expect(k).toBe(0);
        const at = scene.step(0).riders[k];
        expect(at.parked).toBe(true);
        expect(Math.hypot(at.x - scene.riders[k].slot.x, at.z - scene.riders[k].slot.z)).toBeLessThan(0.05);
        expect(Math.abs(EndShot.turn(at.heading, scene.riders[k].slot.heading))).toBeLessThan(0.02);
    });

    test('a stop that keeps its line, behind the player: it turns round, rides back and parks', () => {
        const behind = { ...stop, keepLine: true };
        const scene = new StopScene({ stop: behind, route, riders: [{ bike: {}, s: 1140, player: true, at: { x: -2.5, z: 1140 }, speed: 14, yaw: 0 }], ground: flat, camera: chase });
        const way = scene.riders[0].way;
        expect(Math.max(...way.z)).toBeGreaterThan(1140 + 11);
        const end = EndShot.trackAt(scene.ride, 0, 1e9);
        expect(Math.hypot(end.x - scene.riders[0].slot.x, end.z - scene.riders[0].slot.z)).toBeLessThanOrEqual(PARK.m);
        expect(scene.cardAt).toBeGreaterThanOrEqual(scene.flyS + EndShot.TUNING.holdFirstS);
        let prev = scene.step(0).camera;
        while (scene.t < scene.cardAt) {
            const c = scene.step(1 / 60).camera;
            expect(Math.hypot(c.eye.x - prev.eye.x, c.eye.y - prev.eye.y, c.eye.z - prev.eye.z)).toBeLessThan(0.8);
            expect(turnDeg(prev, c)).toBeLessThan(1.5);
            prev = c;
        }
    });

    test('a stop with a hand-set shot holds that place, bearing, pitch and lens; a photo\'s hold sets the way it looks', () => {
        const own = { ...stop, id: 'd-end', shot: { x: 5, z: 520, upM: 4, bearing: 80, pitch: -6, hfov: 66 } };
        const hold = EndShot.compose(own, EndShot.bays(own, 3).bays, flat, 16 / 9);
        expect([hold.eye.x, hold.eye.y, hold.eye.z]).toEqual([5, 104, 520]);
        expect(hold.yaw).toBeCloseTo(-80 * Math.PI / 180, 9);
        expect(hold.pitch).toBeCloseTo(-6 * Math.PI / 180, 9);
        // A photo's hold (bearing 90: east, +x): the composed view looks within yawMostDeg of it
        const photo = { ...stop, id: 'e-end', hold: { x: 31, z: 510, upM: 1.6, bearing: 90, pitch: -6, hfov: 70 } };
        const views = EndShot.views(photo, { x: 20, z: 510 }, flat);
        expect(views[0].x).toBeCloseTo(1, 6);
        const held = EndShot.compose(photo, EndShot.bays(photo, 4, views[0]).bays, flat, 16 / 9);
        expect(Math.abs(EndShot.turn(held.yaw, -Math.PI / 2))).toBeLessThanOrEqual(EndShot.TUNING.yawMostDeg * Math.PI / 180 + 1e-9);
    });

    // The owner's shots at Goschenen and the Tremola followed 60 to 80 s of access road. A long way in is ridden at the
    // group's pace where it is straight, and the camera follows at most followMostS before it cranes to the held view
    // (the rest of the ride, unseen, runs fast: the next test)
    test('a long way in: the group\'s pace on the straight, and the crane from followMostS', () => {
        const T = EndShot.TUNING;
        const far = { ...stop, keepLine: true };
        const scene = new StopScene({ stop: far, route, riders: [{ bike: {}, s: 1140, player: true, at: { x: -2.5, z: 1140 }, speed: 14, yaw: 0 }], ground: flat, camera: chase });
        expect(scene.playerParkedS).toBeGreaterThan(T.followMostS + T.craneLeadS);
        expect(scene.craneAt).toBeLessThanOrEqual(T.followMostS + 1e-9);
        expect(scene.flyS).toBeLessThanOrEqual(T.followMostS + T.craneLongMostS + 1e-6);
        let top = 0;
        for (let t = 0; t < scene.playerParkedS; t += 0.25) top = Math.max(top, EndShot.trackAt(scene.ride, 0, t).speed);
        expect(top).toBeGreaterThan(T.calmMs + 4);
        expect(top).toBeLessThanOrEqual(Math.max(14, T.fastMs) + 1e-6);
    });

    // Once the camera holds, a ride that no one sees runs WARP times as fast: the held view does not wait 20 s for a
    // player still on the access road. Seen, every rider rides at its own pace
    test('once held, the ride runs fast while nobody riding is in the held view, and at its own pace while seen', () => {
        const far = { ...stop, keepLine: true };
        const scene = new StopScene({ stop: far, route, riders: [{ bike: {}, s: 1140, player: true, at: { x: -2.5, z: 1140 }, speed: 14, yaw: 0 }], ground: flat, camera: chase });
        let card = null, fast = 0, seenFast = 0, last = 0;
        while (scene.t < scene.cardAt + 1 && card === null) {
            const frame = scene.step(1 / 60);
            const ran = scene.rideT - last;
            last = scene.rideT;
            if (ran > 1 / 60 + 1e-9) {
                fast++;
                if (scene.inHold(frame.riders[0]) && !frame.riders[0].parked) seenFast++;
            }
            if (frame.card) card = scene.t;
        }
        expect(card).not.toBeNull();
        expect(card).toBeGreaterThanOrEqual(scene.flyS + EndShot.TUNING.holdFirstS);
        // (the card before the ride's own clock would have had it: the unseen part of the ride ran fast)
        if (fast) expect(card).toBeLessThan(scene.cardAt);
        // (a frame that ran fast had nobody riding in view at its start: at most one frame for each time a rider rides
        // into view. The held view frames the stop's whole row of bays, and the player, turning into its bay, rides
        // out of the view at its edge and in again: two entries)
        expect(seenFast).toBeLessThanOrEqual(2);
    });

    test('a hold with its own air eases the haze from the ride\'s with the crane, never in one frame', () => {
        const base = { perM: 1 / 4400, most: 0.94 };
        const hold = { haze: { perM: 1 / 7500 } };
        expect(StopScene.hazeAt(hold, 5, base, 15, 5).perM).toBeCloseTo(base.perM, 12);
        expect(StopScene.hazeAt(hold, 15, base, 15, 5).perM).toBeCloseTo(1 / 7500, 12);
        expect(StopScene.hazeAt(hold, 6, base, 15, 5).most).toBe(0.94);
        expect(StopScene.hazeAt({}, 1, base, 15, 5)).toBeNull();
        let last = base.perM;
        for (let t = 5; t <= 15; t += 1 / 60) {
            const now = StopScene.hazeAt(hold, t, base, 15, 5).perM;
            expect(Math.abs(now - last)).toBeLessThan((base.perM - 1 / 7500) / 100);
            last = now;
        }
    });

    test('a stop with its own photo hold keeps it as the fallback, at that place, bearing, pitch and lens', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'worlds/gotthard/manifest.json'), 'utf8'));
        const lookout = manifest.stops.find(s => s.id === 'gotthard-north-end');
        const row = StopScene.HOLDS[lookout.id];
        expect(row).toBeTruthy();
        const ground = (x, z) => StopScene.planeY(lookout, x, z);
        const hold = StopScene.holdOf(lookout, ground, 2.39);
        expect(hold.eye.x).toBe(row.x);
        expect(hold.eye.z).toBe(row.z);
        expect(hold.eye.y).toBeCloseTo(ground(row.x, row.z) + row.upM, 6);
        expect(hold.yaw).toBeCloseTo(-row.bearing * Math.PI / 180, 9);
        expect(hold.pitch).toBeCloseTo(row.pitch * Math.PI / 180, 9);
        expect(StopScene.vfovOf(row.hfov, 1, row.vfovMost)).toBe(row.vfovMost);
        const wide = hold.fov * Math.PI / 180;
        expect(2 * Math.atan(Math.tan(wide / 2) * 2.39) * 180 / Math.PI).toBeCloseTo(row.hfov, 6);
    });

    test('the card waits for the held view and every rider off; a skip puts everyone parked and off, the card up', () => {
        const riders = ridersOf([10, 20, 30, 40, 50]);
        const scene = new StopScene({ stop, route, riders, ground: flat, camera: chase });
        expect(scene.cardAt).toBeGreaterThanOrEqual(scene.allParkedS + StopScene.GET_OFF_S);
        expect(scene.step(scene.cardAt - 0.1).card).toBe(false);
        expect(scene.step(0.2).card).toBe(true);
        const fresh = new StopScene({ stop, route, riders, ground: flat, camera: chase });
        fresh.skip();
        const frame = fresh.step(0);
        expect(frame.card).toBe(true);
        expect(frame.camera.eye).toEqual(fresh.hold.eye);
        frame.riders.forEach(r => { expect(r.parked).toBe(true); expect(r.stand).toBe(true); });
    });
});

// The tour's legs (js/world/tour.js): each ends at its end stop and starts at its start stop as it is ridden, the
// data turned round for a leg ridden against its stage (WorldData.useStage)
describe('the stops of the tour\'s legs', () => {
    const { WorldData, WorldTour } = new Function(`${loadScript('world/tour.js')}\n${loadScript('world/data.js')}\nreturn { WorldData, WorldTour };`)();
    const view = (leg) => {
        const read = f => JSON.parse(fs.readFileSync(path.join(REPO, leg.folder, f), 'utf8'));
        const data = new WorldData({ base: leg.folder });
        data.manifest = read('manifest.json');
        data.ride = read('ride.json');
        data.junctions = read('graph/junctions.json');
        data.edges = data.ride.path.reduce((out, use) => { out[use.edgeId] = { length: 0 }; return out; }, []);
        data.file = { ride: data.ride, junctions: data.junctions, places: data.manifest.places, structures: data.manifest.structures, landmarks: data.manifest.landmarks, stops: data.manifest.stops, junctionS: data.manifest.junctions };
        data.useStage(data.manifest.stages.find(s => s.id === leg.id));
        return data;
    };

    for (const leg of WorldTour.built()) {
        test(`leg ${leg.n} (${leg.id}): one stop at its start, one at its end, its finish line leadM before the end's turn-in`, () => {
            const data = view(leg);
            const env = { stage: data.stage, stops: data.manifest.stops };
            const end = StopScene.stopAt(env);
            expect(end).toBeTruthy();
            if (leg.end) expect(end.id).toBe(leg.end);
            expect(data.manifest.stops.filter(s => s.at === 'start')).toHaveLength(1);
            if (leg.start) expect(data.manifest.stops.find(s => s.at === 'start').id).toBe(leg.start);
            // (the turn-in after the line, by the importer's lead: tools/world/stops.mjs STOP.leadM)
            expect(end.s - data.stage.to).toBeCloseTo(60, 0);
            expect(end.keepLine).toBeUndefined();
            expect(data.stage.from).toBeLessThan(data.stage.to);
        });
    }

    test('leg 1 ends at the lookout and holds the lookout\'s photo-matched shot, as the Gotthard leg does', () => {
        const data = view(WorldTour.built()[0]);
        const end = StopScene.stopAt({ stage: data.stage, stops: data.manifest.stops });
        expect(end.kind).toBe('lookout');
        const ground = (x, z) => StopScene.planeY(end, x, z);
        const hold = StopScene.holdOf(end, ground, 2.39);
        const row = StopScene.HOLDS['gotthard-north-end'];
        expect([hold.eye.x, hold.eye.z]).toEqual([row.x, row.z]);
        expect(hold.yaw).toBeCloseTo(-row.bearing * Math.PI / 180, 9);
        expect(hold.haze).toEqual({ perM: expect.closeTo(1 / 7500, 8) });
    });
});

describe('the tables', () => {
    test('every stop kind of the importer has a hold; the owner\'s three riders vape, and nobody else', () => {
        const kinds = fs.readFileSync(path.join(REPO, 'tools/world/stops.mjs'), 'utf8').match(/STOP_KINDS = Object\.freeze\(\[([^\]]+)\]/)[1].match(/'(\w+)'/g).map(k => k.slice(1, -1));
        for (const kind of kinds) {
            const hold = StopScene.KINDS[kind].hold;
            expect(hold.eye.length).toBe(3);
            expect(hold.look.length).toBe(3);
            expect(hold.hfov).toBeGreaterThan(20);
        }
        expect(CHARACTERS.filter(c => (c.stop || []).includes('vape')).map(c => c.id).sort()).toEqual(['guy', 'lucy', 'tim']);
    });

    test('the held shot never draws less than the level in force, and raises something at every level', () => {
        const Quality = new Function(`${loadScript('quality.js')}\nreturn Quality;`)();
        for (const level of Quality.LEVELS) {
            const raise = StopScene.RAISE[level.id];
            expect(raise).toBeTruthy();
            expect(Object.keys(raise).length).toBeGreaterThan(0);
            for (const key of ['treeShare', 'treeNear', 'pixelRatio', 'shadowMap', 'msaa', 'effectMs']) {
                if (raise[key] !== undefined) expect(raise[key]).toBeGreaterThanOrEqual(level[key]);
            }
            if (raise.tileLodM) {
                expect(raise.tileLodM[0]).toBeGreaterThanOrEqual(700);
                expect(raise.tileLodM[1]).toBeGreaterThan(raise.tileLodM[0]);
            }
            for (const key of ['treeNearM', 'treeMidM', 'triangleScale']) if (raise[key] !== undefined) expect(raise[key]).toBeGreaterThan(key === 'triangleScale' ? 1 : 100);
            if (raise.treeNear !== undefined) expect(raise.treeNear).toBeLessThanOrEqual(48);
        }
        // The levels a phone or a tablet starts at raise nothing that costs every frame's pixels, samples or effects
        for (const id of ['lowest', 'low', 'medium', 'high']) for (const key of ['pixelRatio', 'shadowMap', 'msaa', 'effectMs']) expect(StopScene.RAISE[id][key]).toBeUndefined();
        // The held view's own land, ride and houses reach further at every level up, a phone's least (viewM)
        const reach = Quality.LEVELS.map(level => StopScene.RAISE[level.id].viewM);
        for (let k = 0; k < reach.length; k++) {
            expect(reach[k]).toBeGreaterThan(WorldStreamerLike.BIKE_TILE_M);
            if (k) expect(reach[k]).toBeGreaterThanOrEqual(reach[k - 1]);
        }
        expect(Math.max(...['lowest', 'low', 'medium', 'high'].map(id => StopScene.RAISE[id].viewM))).toBeLessThan(StopScene.RAISE.ultra.viewM);
        for (const level of Quality.LEVELS) expect(StopScene.RAISE[level.id].windowScale || 1).toBeGreaterThanOrEqual(1);
    });

    // The owner at a pass's car park, 2026-12-02: "this view should move forward a little so we can see more of the roads"
    test('the held view shows more of the road the leg came by than the first view that fits, the bikes still low', () => {
        // (the land falls 300 m from 40 m past the bays on +x; the road the leg came by zigzags up it to the stop)
        const valley = (x, z) => (x < 40 ? 100 : x < 640 ? 100 - (x - 40) * 0.5 : -200);
        const road = [];
        for (let k = 0; k < 160; k++) {
            const x = 60 + k * 4, z = 510 + 120 * Math.sin(k / 9);
            road.push({ x, y: valley(x, z) + 0.5, z });
        }
        const plan = EndShot.bays(stop, 4, { x: 1, z: 0 });
        const first = EndShot.compose(stop, plan.bays, valley, 16 / 9, null, 0.76, [], null);
        const best = EndShot.compose(stop, plan.bays, valley, 16 / 9, null, 0.76, [], road);
        const seen = h => EndShot.roadSeen(h.eye, h.yaw, h.pitch, h.fov, 16 / 9, 0.76, road, new Uint8Array(road.length), valley);
        expect(seen(best)).toBeGreaterThan(0);
        expect(seen(best)).toBeGreaterThanOrEqual(seen(first));
        // (the same rule again gives the same view)
        expect(EndShot.compose(stop, plan.bays, valley, 16 / 9, null, 0.76, [], road).eye).toEqual(best.eye);
        // (every bike in the picture, low in it)
        let sum = 0, n = 0;
        for (const b of plan.bays) for (const up of [0, 1.2]) {
            const q = EndShot.project(best.eye, best.yaw, best.pitch, best.fov, 16 / 9, { x: b.x, y: 100 + up, z: b.z });
            expect(Math.abs(q.x)).toBeLessThanOrEqual(0.95);
            expect(q.y).toBeGreaterThanOrEqual(-0.76);
            sum += q.y; n++;
        }
        expect(sum / n).toBeLessThanOrEqual(EndShot.TUNING.groupMostY + 1e-9);
        // A road hidden under the land (a tunnel's) counts nothing
        const buried = road.map(p => ({ ...p, y: p.y - 30 }));
        expect(EndShot.roadSeen(best.eye, best.yaw, best.pitch, best.fov, 16 / 9, 0.76, buried, new Uint8Array(buried.length), valley)).toBe(0);
    });

    test('the held view draws the houses it shows past the scenery reach, and none behind it or past its reach', () => {
        const hold = { eye: { x: 0, y: 120, z: 0 }, yaw: -Math.PI / 2, pitch: -0.1, fov: 40, aspect: 16 / 9 };
        // (it looks along +x)
        const houses = [{ x: 1500, z: 0 }, { x: 1500, z: 400 }, { x: -1500, z: 0 }, { x: 5000, z: 0 }, { x: 200, z: 0 }, { x: 1500, z: 3000 }];
        expect(StopScene.viewHouses(houses, hold, { x: 0, z: 0 }, 4000)).toEqual([houses[0], houses[1]]);
        expect(StopScene.viewHouses(houses, hold, { x: 0, z: 0 }, 1000)).toEqual([]);
        expect(StopScene.viewHouses(houses, null, { x: 0, z: 0 }, 4000)).toEqual([]);
    });

    test('each shipped stop draws its area and a restaurant its tables', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'worlds/gotthard/manifest.json'), 'utf8'));
        for (const s of manifest.stops) expect(StopScene.areaGeometry(s).positions.length).toBeGreaterThan(0);
        const restaurant = manifest.stops.find(s => s.kind === 'restaurant');
        expect(StopScene.propsGeometry(restaurant).positions.length).toBeGreaterThan(0);
    });
});
