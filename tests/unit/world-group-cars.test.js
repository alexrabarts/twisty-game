/**
 * @jest-environment node
 */
// The group does not sit behind slow cars (GROUP.pass.car): over the first minutes down from the lookout, where the
// ride meets cars going its way alone and nose to tail, the riders go by, in file and past a whole row, none waits
// behind for long, and none touches a car or rides out toward one that comes. The player here rides through the cars,
// so that the riders alone meet them. Before, one rider sat behind two cars for the rest of the leg (759 s) and the
// others behind that rider.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { groupRide } from '../helpers/world-group.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, WorldEnvironment, CHARACTERS } = game;
// (about a third of a pass's cars are sports cars since 2026-12-31, quicker than the group: nobody sits behind one, so they
// leave too few to go by. Every driver here is an everyday one)
const kindOf = Traffic.kindOf;
Traffic.kindOf = (...args) => { const kind = kindOf.apply(Traffic, args); return Traffic.KINDS[kind].fast ? 'saloon05' : kind; };
const SECONDS = 250;
// A bike this close behind another, or behind a car, is in its queue (m)
const QUEUE_M = 40;

describe('the group behind slow cars', () => {
    for (const seed of [7, 8]) {
        test(`seed ${seed}: the riders go by, and no one waits long`, async () => {
            const { fetchFn } = diskFetch();
            const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'lookout-andermatt', fetchFn, models: null, digest: async () => '0' });
            env.scenery.buildTile = () => null;
            const route = env.route, sOf = v => route.fromUnits(v.currentSegment + v.segmentProgress);
            const waits = new Map(), targets = new Map(), touched = [], toward = [];
            let behind = 0, rode = 0, longest = 0, passed = 0;
            groupRide(game, env, {
                rider: CHARACTERS[0], seed, cars: true, seconds: SECONDS,
                player: { s: 130, through: true, drive: Traffic.LANE_DRIVE ? Traffic.LANE_DRIVE.bike : undefined, pace: () => 17 },
                onFrame: ({ t, traffic, riders }) => {
                    const group = traffic.group;
                    for (const bike of riders) {
                        const ride = bike.ride, out = ride.pass.phase === 'out' || ride.pass.phase === 'by';
                        const target = ride.pass.phase && ride.pass.target && ride.pass.target.car ? ride.pass.target : null;
                        if (target && targets.get(bike) !== target) passed += ride.pass.row.length;
                        targets.set(bike, target);
                        for (const car of traffic.cars) {
                            const d = sOf(car) - ride.s;
                            if (car.direction < 0) { if (out && Math.abs(d) < 30) toward.push([+t.toFixed(1), Math.round(d)]); continue; }
                            const wide = (car.spec.width + Traffic.sizeOf('bike', bike.model).width) / 2;
                            if (Math.abs(d) < car.half + 1 && Math.abs(group.sideOf(ride)) < wide) touched.push([+t.toFixed(1), +d.toFixed(1)]);
                        }
                        if (ride.state !== 'ride') { waits.delete(bike); continue; }
                        rode++;
                        let j = ride.index - 1, s = ride.s;
                        while (j >= 0 && !group.line[j].car && group.line[j].s - s < QUEUE_M) s = group.line[j--].s;
                        if (ride.pass.phase || j < 0 || !group.line[j].car || group.line[j].s - s >= QUEUE_M) { waits.delete(bike); continue; }
                        behind++;
                        waits.set(bike, (waits.get(bike) || 0) + 1);
                        longest = Math.max(longest, waits.get(bike) / 60);
                    }
                }
            });
            console.log(`seed ${seed}: ${passed} cars passed, ${Math.round(100 * behind / rode)}% of the ride behind a car, the longest wait ${Math.round(longest)} s`);
            expect(touched.slice(0, 5)).toEqual([]);
            expect(toward.slice(0, 5)).toEqual([]);
            expect(passed).toBeGreaterThanOrEqual(8);
            expect(longest).toBeLessThan(120);
            expect(behind / rode).toBeLessThan(0.5);
        }, 600000);
    }
});

// A player that stays behind a car (the owner, 2026-12-27: "the ai still isn't overtaking traffic"): a rider passed the
// car next ahead of it alone, so a player in between held the whole group for as long as it sat there itself, 208 s of
// the first 240
describe('the group behind a player who follows a car', () => {
    test('the riders go by the player and the car, and touch neither', async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'airolo-lookout', fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const waits = new Map();
        let longest = 0, held = 0, front = 0;
        const { overlaps, traffic: after } = groupRide(game, env, {
            rider: CHARACTERS[0], seed: 7, cars: true, seconds: 180, player: { s: 130, pace: () => 17 },
            onFrame: ({ traffic, riders, playerS }) => {
                const line = traffic.group.line, me = line.findIndex(e => !e.ride && !e.car);
                const stuck = me > 0 && line[me - 1].car && line[me - 1].s - line[me].s < 25;
                if (stuck) held++;
                front = riders.filter(bike => bike.ride.s > playerS).length;
                for (const { ride } of riders) {
                    if (stuck && !ride.pass.phase && ride.s < playerS && playerS - ride.s < QUEUE_M) {
                        waits.set(ride, (waits.get(ride) || 0) + 1);
                        longest = Math.max(longest, waits.get(ride) / 60);
                    } else waits.delete(ride);
                }
            }
        });
        console.log(`the player ${Math.round(held / 60)} s behind a car, ${front} riders in front of it at the end, the longest wait ${Math.round(longest)} s`);
        expect(held / 60).toBeGreaterThan(60);
        expect(overlaps.filter(o => [o.a, o.b].some(v => v === 'car' || v === 'player'))).toEqual([]);
        expect(front).toBeGreaterThanOrEqual(4);
        expect(longest).toBeLessThan(40);
        // (a rider that stands as it swings back in may move: held to the speed it had then, 0, it stood out of its lane for
        // the rest of the leg)
        const { group } = after, one = group.riders[0];
        one.bike.currentSpeed = 0;
        one.pass.phase = 'by';
        group.endPass(one, false);
        group.passing(one, false);
        expect(one.capMs).toBeGreaterThan(1);
    }, 600000);
});

// Two riders held to one speed by what is in front of them: the one that had swung out to pass rode beside the other for
// 15 s and into the bend at the end of the straight
test('a rider that gains nothing on the one it passes is back in its lane before the bend', async () => {
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'gotthard-north', fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const route = env.route, inBend = [];
    let out = 0;
    groupRide(game, env, {
        rider: CHARACTERS[0], seed: 7, cars: true, seconds: 45, player: { s: 130, through: true, pace: () => 17 },
        onFrame: ({ t, riders }) => {
            for (const { ride } of riders) {
                if (-game.Route.keepRight(1) * ride.off < 0.5) continue;
                out++;
                if (Math.abs(route.laneCurve(route.toUnits(ride.s), 1, 0, 0, {}).curvature) > 0.036) inBend.push([t, Math.round(ride.s)]);
            }
        }
    });
    expect(out).toBeGreaterThan(100);
    expect(inBend).toEqual([]);
}, 300000);
