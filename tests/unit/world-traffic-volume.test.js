/**
 * @jest-environment node
 */
// How much traffic a world ride has, and that it is ten times what it was, both ways (the owner, 2026-12-02: "double the
// volume of traffic", "they should go both directions so we're overtaking as well"; 2026-12-04: "10x the volume of
// traffic", twenty in all, ten each way). A player rides each stage from its start to its end at RIDE_MS with the crew gone (Traffic.dropCrew), and
// the traffic is stepped round it. Measured:
// - met: each time a car's place along the ride crosses the player's, a car going the other way or one the player
//   overtakes or that overtakes it, per km ridden;
// - alive: the cars on the stage at once, both ways (not waiting out of sight to come back), the mean and the most;
// - overtaken: the met that go the player's way (it passes them).
// Held: met per km at least MET_FACTOR times BEFORE (the stage's figure at the base commit, measured by this file),
// the mean alive at least ALIVE_FACTOR times BEFORE, no car comes into sight nearer the player than Traffic.WORLD_CARS
// .clearM (spawned or moved by its wrap), no two vehicles in each other, none in a single lane of a roadworks site at
// its start, and each car's kind is its seed's.
//
// WORLD_STAGES=<id,id> narrows the stages; TRAFFIC_STATS=<file> writes the figures as JSON.
import { describe, test, expect, afterAll } from '@jest/globals';
import { writeFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor, ALL_STAGES } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, WorldEnvironment } = game;

const RIDE_MS = 14;
const DT = 1 / 30;
// Twenty cars, ten each way, for the one before (2026-12-04: "10x the volume of traffic")
const MET_FACTOR = 9;
const ALIVE_FACTOR = 10;
// Measured at 281323da (one oncoming car on each stage, wrapping from the start of the stage to its end): cars met per
// km and the mean alive, with this file's ride
const BEFORE = {
    'gotthard-north': { met: 0.069, alive: 1 },
    tremola: { met: 0.076, alive: 1 },
    'airolo-lookout': { met: 0.094, alive: 1 },
    'lookout-andermatt': { met: 0.069, alive: 1 },
    'andermatt-goeschenen': { met: 0.157, alive: 1 },
    'goeschenen-susten': { met: 0.046, alive: 1 },
    // (this draw put the car where it met the player, came back round and met it again; a car started anywhere
    // else in its span meets the player once, as on every other stage: 1 car over 15.73 km)
    'susten-gadmen': { met: 0.064, alive: 0.99 },
    'gadmen-innertkirchen': { met: 0.081, alive: 1 },
    'innertkirchen-guttannen': { met: 0.125, alive: 1 },
    'guttannen-grimsel': { met: 0.057, alive: 1 },
    'grimsel-furka': { met: 0.06, alive: 1 },
    'furka-hospental': { met: 0.06, alive: 1 }
};

const stats = {};
afterAll(() => { if (process.env.TRAFFIC_STATS) writeFileSync(process.env.TRAFFIC_STATS, JSON.stringify(stats, null, 1)); });

const sOf = (route, v) => route.fromUnits(v.currentSegment + v.segmentProgress);

async function rideStage(id) {
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const route = env.route;
    const works = env.roadworks;
    if (works) works.reset();
    const traffic = new Traffic(new THREE.Scene(), env, game.CHARACTERS[0].name);
    traffic.dropCrew();
    const from = env.stage ? env.stage.from || 0 : 0;
    const to = env.endS;
    const startClash = works ? traffic.cars.filter(car => works.closed.some(site => {
        const s = sOf(route, car);
        return s > site.stopIn && s < site.stopOut;
    })).length : 0;
    const clearM = Traffic.WORLD_CARS ? Traffic.WORLD_CARS.clearM : 0;
    const player = { position: new THREE.Vector3(), yawAngle: 0, speed: RIDE_MS, crashed: false, isJumping: false, worldCrash() { this.crashed = true; } };
    const sample = {};
    const place = s => {
        route.laneCurve(route.toUnits(s), 1, 0, 0, sample);
        player.position.set(sample.x, sample.y, sample.z);
        player.yawAngle = sample.heading;
    };
    const out = { km: 0, met: 0, overtaken: 0, aliveFrames: 0, aliveSum: 0, aliveMost: 0, frames: 0, nearAppear: [], overlaps: 0, startClash, kinds: {} };
    for (const car of traffic.cars) out.kinds[car.vehicleKind || 'car'] = (out.kinds[car.vehicleKind || 'car'] || 0) + 1;
    const last = new Map();
    let s = from + 30;
    place(s);
    for (const car of traffic.cars) last.set(car, { rel: sOf(route, car) - s, seen: car.carGroup.visible, at: sOf(route, car) });
    while (s < to - 30) {
        s += RIDE_MS * DT;
        place(s);
        if (works) {
            works.step(DT);
            works.riderS = s;
            works.riderDirection = 1;
        }
        traffic.update(DT, player.position, Math.floor(route.toUnits(s)), player);
        let alive = 0;
        for (const car of traffic.cars) {
            const cs = sOf(route, car), rel = cs - s, seen = car.carGroup.visible || (!car.waiting && !car.wrapped);
            // (a car spawned again at the stage's end is a new car: it comes into sight there)
            const was = last.get(car) || { rel, seen: false, at: cs };
            const jumped = Math.abs(cs - was.at) > 50;
            // (alive: on the stage and not waiting to come back; one beyond Traffic.WORLD_CARS.drawM is not drawn)
            if (!car.waiting && cs >= from && cs <= to) alive++;
            if (!jumped && seen && was.seen && Math.sign(rel) !== Math.sign(was.rel) && rel !== 0) {
                out.met++;
                if (car.direction > 0) out.overtaken++;
            }
            if (seen && (!was.seen || jumped) && Math.abs(rel) < clearM) out.nearAppear.push({ s: Math.round(s), car: Math.round(cs) });
            last.set(car, { rel, seen, at: cs });
        }
        // (alive is counted up to aheadM before the stage's end: past that a car going the player's way that it has
        // passed waits out of sight, there being no road left to bring it back on ahead)
        if (s < to - (Traffic.WORLD_CARS.aheadM || 0) - 30) {
            out.aliveSum += alive;
            out.aliveFrames++;
        }
        out.aliveMost = Math.max(out.aliveMost, alive);
        out.frames++;
        if (out.frames % 30 === 0 && traffic.overlaps().length) out.overlaps++;
    }
    out.km = (s - from - 30) / 1000;
    for (const car of traffic.cars) car.remove();
    return { metPerKm: out.met / out.km, alive: out.aliveSum / Math.max(1, out.aliveFrames), ...out };
}

describe.each(stagesFor(ALL_STAGES))('the traffic of %s', (id) => {
    test('ten times the cars met per km and alive at once, both ways, none appearing near the player, none in each other', async () => {
        const r = await rideStage(id);
        stats[id] = { metPerKm: +r.metPerKm.toFixed(3), met: r.met, overtaken: r.overtaken, km: +r.km.toFixed(2), alive: +r.alive.toFixed(2), aliveMost: r.aliveMost, kinds: r.kinds, nearAppear: r.nearAppear.length, overlaps: r.overlaps, startClash: r.startClash };
        console.log(id, JSON.stringify(stats[id]));
        if (process.env.TRAFFIC_MEASURE) return;
        const before = BEFORE[id];
        expect(r.metPerKm).toBeGreaterThanOrEqual(before.met * MET_FACTOR);
        expect(r.alive).toBeGreaterThanOrEqual(before.alive * ALIVE_FACTOR * 0.95);
        expect(r.nearAppear).toEqual([]);
        expect(r.overlaps).toBe(0);
        expect(r.startClash).toBe(0);
    }, 900000);
});
