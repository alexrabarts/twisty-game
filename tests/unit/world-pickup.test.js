/**
 * @jest-environment node
 */
// The pick-up after a crash (Vehicle.PICKUP, pickupFrame, beginPickup, drawPickup): a restart adds no time, so a crash
// costs what the rider is seen to do. After the fall the bike is put down lying on the side it fell to; the rider gets
// up, walks to it, lifts it upright, gets on and rides off from rest, on the clock. Here: the timeline is about the 5 s
// a restart once added unseen and plays with no jump; the real Vehicle holds still and takes no input through it, its
// rider stands on the ground, and it ends with him on the seat exactly as he rode; and a ghost replays the same pick-up
// at the same time from nothing but its trace (GhostRider.pickupAt).
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { loadGhostTrace } from '../helpers/ghost.js';
import { DT, bikeAt, poseOf } from '../helpers/rider-fall.js';

const game = loadGame();
const { Vehicle, THREE } = game;
const GhostTrace = loadGhostTrace();
const GhostRider = new Function('THREE', 'Vehicle', 'GhostTrace', `${loadScript('world/ghost.js')}\nreturn GhostRider;`)(THREE, Vehicle, GhostTrace);
const K = Vehicle.PICKUP;
const main = loadScript('main.js');
const fadeOut = Number(/Game\.WORLD_PICKUP = \{ fadeOutS: ([0-9.]+)/.exec(main)[1]);

// A bike put down after a crash at (0, 10, 0) heading `heading`, lying on `lay`, as Game.restartInPlace puts it down
function putDown({ lay = 1, heading = 0.7 } = {}) {
    const v = bikeAt(game, { y: 10, heading, speed: 0 });
    v.crashed = true;
    v.crashAngle = lay * 0.6;
    v.reset();
    v.position.set(0, 10, 0);
    v.yawAngle = heading;
    v.speed = 0;
    v.beginPickup(lay);
    v.updateMesh();
    return v;
}

// The rider's soles and his middle in the world, as drawn
function riderPoints(v) {
    v.group.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    v.rider.getWorldPosition(at);
    // (each boot's lowest drawn point: a foot on its toes has its heel up)
    const p = new THREE.Vector3(), soles = [-1, 1].map(side => {
        let low = Infinity;
        for (const end of v.legs[side].ends) end.traverse(o => {
            if (!o.isMesh) return;
            o.updateWorldMatrix(true, false);
            for (let i = 0; i < o.geometry.attributes.position.count; i++) low = Math.min(low, p.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld).y);
        });
        return low;
    });
    return { x: at.x, y: at.y, z: at.z, sole: Math.min(...soles) };
}

describe('the pick-up\'s timeline', () => {
    test('with the dip to black it is about the 5 s a restart used to add, and the bike is up before he gets on', () => {
        expect(K.T + fadeOut).toBeGreaterThanOrEqual(4.2);
        expect(K.T + fadeOut).toBeLessThanOrEqual(5.5);
        const order = [K.rise, K.walk, K.reach, K.raise, K.turn, K.over, K.T];
        for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
        expect(K.seatFrom).toBeGreaterThan(K.raise);
        expect(Vehicle.pickupFrame(0).lift).toBe(0);
        expect(Vehicle.pickupFrame(K.reach).lift).toBe(0);
        expect(Vehicle.pickupFrame(K.raise).lift).toBe(1);
        expect(Vehicle.pickupFrame(K.T)).toMatchObject({ lift: 1, seat: 1, grip: 1 });
    });

    test('it plays with no jump: every channel moves a little each 240th of a second, the lift only up', () => {
        const step = 1 / 240;
        let last = Vehicle.pickupFrame(0, undefined);
        const flat = f => [f.across, f.along, f.face, f.pitch / 57.3, ...f.arms.flat().map((a, i) => (i % 3 === 2 ? a : a / 57.3)), ...f.legs.flat().map((a, i) => (i % 3 === 2 ? a : a / 57.3)), f.grip, f.seat];
        let worst = 0;
        for (let t = step; t <= K.T + 1e-9; t += step) {
            const f = Vehicle.pickupFrame(t, undefined);
            const a = flat(last), b = flat(f);
            for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(b[i] - a[i]));
            expect(f.lift).toBeGreaterThanOrEqual(last.lift);
            last = f;
        }
        // (0.05 m, 0.05 rad or 0.05 of a bend in a 240th of a second at the most)
        expect(worst).toBeLessThan(0.05);
    });
});

describe('the pick-up on the real bike', () => {
    test('the bike stands still and takes no input until he is on it, then rides off from rest', () => {
        const v = putDown();
        const start = v.position.clone();
        let ticks = 0;
        while (v.pickup) {
            v.update(DT, 1, 1, 0, 1);
            ticks++;
            if (v.pickup) {
                expect(v.speed).toBe(0);
                expect(Math.hypot(v.position.x - start.x, v.position.z - start.z)).toBeLessThan(1e-6);
            }
            expect(ticks).toBeLessThan(60 * (K.T + 1));
        }
        expect(ticks * DT).toBeCloseTo(K.T, 1);
        for (let i = 0; i < 60; i++) v.update(DT, 0, 1, 0, 0);
        expect(v.speed).toBeGreaterThan(1);
    });

    test('the bike lies on the side it fell to and is lifted upright; the rider stands on the ground beside it', () => {
        for (const lay of [1, -1]) {
            const v = putDown({ lay });
            expect(v.group.rotation.z).toBeCloseTo(lay * Math.PI / 2, 6);
            expect(v.group.position.y).toBeCloseTo(10 + K.layM, 6);
            let away = 0, lowest = Infinity, highest = -Infinity;
            // The low side of the bike in the world (Vehicle.beginRiderFall's lowX, lowZ)
            const low = lay > 0 ? -1 : 1, lx = Math.cos(v.yawAngle) * low, lz = -Math.sin(v.yawAngle) * low;
            while (v.pickup) {
                const t = v.pickup.t;
                const p = riderPoints(v);
                if (t > 0.05 && t < K.astride[0]) {
                    // On his feet, until he goes up over the seat: his lowest sole on the ground, never in it
                    lowest = Math.min(lowest, p.sole - 10);
                    highest = Math.max(highest, p.sole - 10);
                }
                if (t > 0.05 && t < K.reach) away = Math.max(away, (p.x - v.position.x) * lx + (p.z - v.position.z) * lz);
                if (t > 0.05 && t < K.raise) expect([lay, t, (p.x - v.position.x) * lx + (p.z - v.position.z) * lz > 0.5]).toEqual([lay, t, true]);
                v.update(DT, 0, 0, 0, 0);
            }
            expect([lay, Math.abs(lowest) < 0.02, Math.abs(highest) < 0.02]).toEqual([lay, true, true]);
            expect(away).toBeGreaterThan(1.2);
            // (up at the lean a stopped bike stands at, on the foot it puts down, with no step from the lift's end)
            expect(Math.abs(v.group.rotation.z)).toBeLessThan(0.2);
        }
    });

    test('the hands hold the low grip once the bike is up, and he ends on the seat exactly as he rode', () => {
        // (a bike that stood as long with nobody down: the rider as he sits on a stopped bike)
        const v = bikeAt(game, { y: 10, heading: 0.7, speed: 0 });
        const p = putDown();
        let ticks = 0;
        for (const q = putDown(); q.pickup; ticks++) q.update(DT, 0, 0, 0, 0);
        for (let i = 0; i <= ticks; i++) v.update(DT, 0, 0, 0, 0);
        const riding = poseOf(v);
        while (p.pickup && p.pickup.t < K.raise) p.update(DT, 0, 0, 0, 0);
        // At the top of the lift the low side's hand is on its grip, in the bike's axes
        p.group.updateMatrixWorld(true);
        const low = -1;
        const hand = p.arms[low].at().clone().applyMatrix4(p.rider.matrixWorld);
        const grip = p.arms[low].end.clone().applyEuler(new THREE.Euler(p.riderBaseRotX || 0, 0, 0)).add(p.riderBasePos).applyMatrix4(p.group.matrixWorld);
        expect(hand.distanceTo(grip)).toBeLessThan(0.05);
        while (p.pickup) p.update(DT, 0, 0, 0, 0);
        p.update(DT, 0, 0, 0, 0);
        expect(poseOf(p)).toEqual(riding);
    });

    test('a crash during the pick-up ends it, and the fall takes over', () => {
        const v = putDown();
        for (let i = 0; i < 60; i++) v.update(DT, 0, 0, 0, 0);
        v.worldCrash('You hit a car', null, 'car');
        expect(v.pickup).toBeNull();
    });
});

describe('getting on and off', () => {
    const standing = () => {
        const v = bikeAt(game, { y: 10, heading: 0.7, speed: 0 });
        v.position.set(0, 10, 0);
        v.footT = 1;
        v.updateMesh();
        return v;
    };
    const run = (v, seen) => {
        let n = 0;
        while (v.pickup && ++n < 600) { v.update(DT, 1, 1, 0, 0); if (seen && v.pickup) seen(); }
        return n * DT;
    };

    test.each([1, -1])('off on side %i: he ends standing beside the bike, on the ground, and then on it again as he rode', (side) => {
        const v = standing(), seat = v.rider.position.clone(), turn = v.rider.quaternion.clone();
        let off = 0, last = null, most = 0;
        const watch = () => {
            v.group.updateMatrixWorld(true);
            const p = v.rider.getWorldPosition(new THREE.Vector3());
            if (last) most = Math.max(most, p.distanceTo(last));
            last = p;
        };
        v.beginMount(-1, side, () => { off++; });
        const tookOff = run(v, watch);
        expect(off).toBe(1);
        expect(tookOff).toBeLessThan(2.2);
        // (where he stood last is where the walk starts: mountPlace)
        const [out, along] = v.mountPlace(side), c = Math.cos(0.7), s = Math.sin(0.7);
        expect(Math.hypot(last.x - (c * side * out + s * along), last.z - (-s * side * out + c * along))).toBeLessThan(0.12);
        last = null;
        v.beginMount(1, side);
        v.updateMesh();
        expect(Math.abs(riderPoints(v).sole - 10)).toBeLessThan(0.05);
        const tookOn = run(v, watch);
        expect(tookOn).toBeLessThan(2.2);
        // (nothing jumps on the way: under 4 m/s)
        expect(most).toBeLessThan(0.07);
        expect(v.rider.position.distanceTo(seat)).toBeLessThan(1e-6);
        expect(Math.abs(v.rider.quaternion.dot(turn))).toBeCloseTo(1, 6);
        expect(v.speed).toBe(0);
    });
});

describe('a ghost replays the pick-up', () => {
    test('from its trace alone: the put-down after a crash, at the same time and in the same place', () => {
        // The player: riding, a put-down after a crash, the pick-up, riding on. The trace takes every frame as
        // Game.stepGhost does, on the race clock
        const v = bikeAt(game, { y: 10, heading: 0.7, speed: 12 });
        const rec = new GhostTrace.Recorder({ boardId: 'world-test-v1', rider: 'tim', bike: 'cb500' });
        const pose = () => ({ x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, yaw: v.group.rotation.y, pitch: v.group.rotation.x, roll: v.group.rotation.z });
        const seen = [];
        let ms = 0;
        rec.step(0, pose());
        for (let i = 0; i < 60; i++) {
            v.update(DT, 0, 0.3, 0, 0);
            ms += DT * 1000;
            rec.step(ms, pose());
        }
        v.crashed = true;
        v.crashAngle = -0.6;
        v.reset();
        v.position.set(5, 10, 3);
        v.yawAngle = 0.7;
        v.speed = 0;
        v.beginPickup(-1);
        v.updateMesh();
        rec.step(ms, pose(), true, false);
        const putAt = ms;
        while (v.pickup) {
            v.update(DT, 0, 0, 0, 0);
            ms += DT * 1000;
            rec.step(ms, pose());
            seen.push({ ms, ...riderPoints(v) });
        }
        for (let i = 0; i < 60; i++) {
            v.update(DT, 0, 0.3, 0, 0);
            ms += DT * 1000;
            rec.step(ms, pose());
        }
        const trace = GhostTrace.quantised(rec.finish(ms, pose(), { timeMs: Math.round(ms), gates: [] }));
        const put = GhostTrace.restarts(trace)[0];
        expect(Math.abs(put.ms - putAt)).toBeLessThanOrEqual(DT * 1000);
        expect(GhostRider.pickupAt(trace, put.ms - 1, K.T)).toBeNull();
        expect(GhostRider.pickupAt(trace, put.ms + 1000, K.T)).toEqual({ t: 1, lay: -1 });
        expect(GhostRider.pickupAt(trace, put.ms + K.T * 1000 + 1, K.T)).toBeNull();
        // The ghost: the same bike's group and rider in the ghost's group (the crew's rig in the game)
        const ghost = new GhostRider(new THREE.Scene(), trace);
        const stand = bikeAt(game, { speed: 0 });
        stand.group.position.set(0, 0, 0);
        stand.group.rotation.set(0, 0, 0);
        ghost.body.add(stand.group);
        ghost.rig = Vehicle.pickupRig(stand);
        let worst = 0;
        for (const at of seen) {
            if (at.ms - putAt < 0.15 * 1000 || at.ms - putAt > (K.astride[0] - 0.1) * 1000) continue;
            ghost.update(at.ms, null);
            ghost.group.updateMatrixWorld(true);
            const g = riderPoints(stand);
            worst = Math.max(worst, Math.hypot(g.x - at.x, g.y - at.y, g.z - at.z));
        }
        console.log(`the ghost's rider from the player's through the pick-up: ${(worst * 100).toFixed(1)} cm at the most`);
        // (the put-down's time is kept to the frame, at most a 60th of a second early, and he walks at about 2 m/s)
        expect(worst).toBeLessThan(0.06);
        // And back on its seat once it is done
        ghost.update(put.ms + (K.T + 0.5) * 1000, null);
        expect(ghost.pickingUp).toBe(false);
        expect(stand.rider.position.toArray()).toEqual(stand.riderBasePos.toArray());
    });

    // Two ghosts at once (the leg record and the own best, GhostLineup): each plays its own pick-up from its own trace,
    // with its own rig, and one picking up leaves the other's rider on its seat
    test('two ghosts at once each replay their own pick-up', () => {
        const run = (startMs) => {
            const v = bikeAt(game, { y: 10, heading: 0.7, speed: 12 });
            const rec = new GhostTrace.Recorder({ boardId: 'world-test-v1', rider: 'tim', bike: 'cb500' });
            const pose = () => ({ x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, yaw: v.group.rotation.y, pitch: v.group.rotation.x, roll: v.group.rotation.z });
            let ms = 0;
            rec.step(0, pose());
            while (ms < startMs) {
                v.update(DT, 0, 0.3, 0, 0);
                ms += DT * 1000;
                rec.step(ms, pose());
            }
            v.crashed = true;
            v.crashAngle = 0.6;
            v.reset();
            v.position.set(5, 10, 3);
            v.speed = 0;
            v.beginPickup(1);
            v.updateMesh();
            rec.step(ms, pose(), true, false);
            while (v.pickup) {
                v.update(DT, 0, 0, 0, 0);
                ms += DT * 1000;
                rec.step(ms, pose());
            }
            // (both ride on to 16 s: each is on the road at the other's fall)
            while (ms < 16000) {
                v.update(DT, 0, 0.3, 0, 0);
                ms += DT * 1000;
                rec.step(ms, pose());
            }
            return GhostTrace.quantised(rec.finish(ms, pose(), { timeMs: Math.round(ms), gates: [] }));
        };
        // (the leg record falls at 1 s, the own best at 9 s: when one is on its feet the other rides)
        const traces = [run(1000), run(9000)];
        const scene = new THREE.Scene();
        const ghosts = traces.map((trace, i) => {
            const ghost = new GhostRider(scene, trace, { role: i ? 'pb' : 'lr' });
            const stand = bikeAt(game, { speed: 0 });
            stand.group.position.set(0, 0, 0);
            stand.group.rotation.set(0, 0, 0);
            ghost.body.add(stand.group);
            ghost.rig = Vehicle.pickupRig(stand);
            ghost.stand = stand;
            return ghost;
        });
        expect(scene.children.filter(o => o.name === 'ghost')).toHaveLength(2);
        expect(ghosts.map(g => g.look.opacity)).toEqual([GhostRider.LOOKS.lr.opacity, GhostRider.LOOKS.pb.opacity]);
        expect(GhostRider.LOOKS.pb.opacity).toBeLessThan(GhostRider.LOOKS.lr.opacity);
        const puts = traces.map(t => GhostTrace.restarts(t)[0].ms);
        const seat = g => g.stand.rider.position.toArray();
        const base = g => g.stand.riderBasePos.toArray();
        // The leg record's rider is off his seat in its pick-up while the own best's stays on his
        for (const g of ghosts) g.update(puts[0] + 1000, null);
        expect(ghosts.map(g => g.pickingUp)).toEqual([true, false]);
        expect(seat(ghosts[0])).not.toEqual(base(ghosts[0]));
        expect(seat(ghosts[1])).toEqual(base(ghosts[1]));
        // And the other way round at the own best's fall: each from its own trace
        for (const g of ghosts) g.update(puts[1] + 1000, null);
        expect(ghosts.map(g => g.pickingUp)).toEqual([false, true]);
        expect(seat(ghosts[0])).toEqual(base(ghosts[0]));
        expect(seat(ghosts[1])).not.toEqual(base(ghosts[1]));
        // Both at the same point of their own pick-ups pose their riders alike
        ghosts[0].update(puts[0] + 1500, null);
        ghosts[1].update(puts[1] + 1500, null);
        expect(seat(ghosts[1]).map(v => Math.round(v * 100))).toEqual(seat(ghosts[0]).map(v => Math.round(v * 100)));
    });

    test('a put-down with the bike upright (any restart but a crash\'s) plays no pick-up', () => {
        const trace = GhostTrace.create({ boardId: 'b' });
        for (let i = 0; i < 40; i++) for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) trace[key].push(0);
        for (let i = 0; i < 40; i++) trace.roll.push(i < 20 ? 0.2 : 0.05);
        trace.events.push({ kind: GhostTrace.RESTART, i: 20, ms: 1950 });
        trace.endMs = 3900;
        expect(GhostRider.pickupAt(trace, 2500, K.T)).toBeNull();
    });
});
