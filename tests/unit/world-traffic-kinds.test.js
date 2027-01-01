/**
 * @jest-environment node
 */
// The kinds of a world's traffic (Traffic.KINDS): hatchbacks, vans, sports cars, camper vans and coaches, each with its
// size, speed and drive, chosen from each spawn's seed, and the coach that takes the whole road in a tight bend while
// the traffic the other way waits (Traffic.lineFor, Traffic.wideZones, Traffic.wideHolds).
// - The table: shares that sum to 1 and look like a Swiss pass in summer, sizes in order, a coach the longest and
//   widest and the slowest to corner; a spawn's kind and paint are its seed's, the same every time.
// - Every kind on every stage, both ways: its box, on its own line, keeps on the drawn carriageway at every 2 m of the
//   ride, through every hairpin and every roadworks site (each corner within EDGE_SLACK_M of the edge, or within
//   KIND_SLACK_M of the hatchback's worst there).
// - The coach and a rider coming the other way at a hairpin: the rider waits before the bend's stretch while the coach
//   is in it, and nothing is ever in anything else.
// WORLD_STAGES=<id,id> narrows the stages; KINDS_STATS=<file> writes the worst corners as JSON.
import { describe, test, expect, afterAll } from '@jest/globals';
import { writeFileSync } from 'node:fs';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor, ALL_STAGES } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, WorldEnvironment } = game;
const DT = 1 / 60;
// A corner of a box may stand over the carriageway's edge by this much (the kerb stones and the ribbon's own frame)
const EDGE_SLACK_M = 0.15;
// and by no more than this over the hatchback's worst on the stage
const KIND_SLACK_M = 0.05;
// A long kind (the coach, the camper) in a roadworks site's lane change keeps the site's lane (the queue at the stop
// line and the cones), which crosses the road within Roadworks.BLEND_M: its ends sweep over the edge there by up to this
const COACH_WORKS_M = 0.25;
const LONG_WORKS = /^(coach|camper) (up|down) works$/;
// (a coach's long box swings its corner out in a bend the road is only just wide enough for: lookout-andermatt s 11998)
const COACH_BEND_M = 0.25;
const LONG_BEND = /^(coach|camper) (up|down)$/;

const stats = {};
afterAll(() => { if (process.env.KINDS_STATS) writeFileSync(process.env.KINDS_STATS, JSON.stringify(stats, null, 1)); });

async function loadStage(id) {
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    return env;
}

const sOf = (route, v) => route.fromUnits(v.currentSegment + v.segmentProgress);
const putAt = (v, route, s) => {
    const u = route.toUnits(s);
    v.currentSegment = Math.floor(u);
    v.segmentProgress = u - Math.floor(u);
    v.updatePosition();
};

describe('the kinds of a world\'s traffic', () => {
    test('shares like a Swiss pass in summer, sizes in order, and each spawn the same every time', () => {
        const K = Traffic.KINDS;
        const EVERYDAY = ['hatchback', 'hatch05', 'saloon00', 'saloon05', 'tourer05', 'saloon12', 'tourer12', 'coupe90', 'coupe00', 'bubble', 'tiny', 'crossover', 'offroader'];
        const FOR_FUN = ['sports', 'popup', 'roadster', 'longnose', 'highrev', 'flatsix', 'flatsix96', 'flatsix84', 'midlight'];
        const sum = (names, column) => names.reduce((all, name) => all + K[name][column], 0);
        expect([...EVERYDAY, ...FOR_FUN, 'van', 'camper', 'coach'].sort()).toEqual(Object.keys(K).sort());
        for (const column of ['share', 'valley']) {
            expect(sum(Object.keys(K), column)).toBeCloseTo(1, 6);
            expect(sum(EVERYDAY, column)).toBeGreaterThanOrEqual(0.5);
        }
        // ("spawn them more often in the mountains")
        expect(sum(FOR_FUN, 'share')).toBeGreaterThan(3 * sum(FOR_FUN, 'valley'));
        for (const name of ['van', 'camper', 'sports']) expect(K[name].share).toBeLessThan(0.2);
        expect(K.coach.share).toBeLessThanOrEqual(0.06);
        for (const k of Object.values(K)) {
            expect(k.length).toBeGreaterThan(k.wheelbase);
            expect(k.width).toBeGreaterThan(k.track);
            expect(k.colours.length).toBeGreaterThan(0);
        }
        expect(K.coach.length).toBe(Math.max(...Object.values(K).map(k => k.length)));
        expect(K.coach.width).toBe(Math.max(...Object.values(K).map(k => k.width)));
        expect(K.coach.drive.lateral).toBe(Math.min(...Object.values(K).map(k => k.drive.lateral)));
        expect(K.sports.drive.lateral).toBe(Math.max(...Object.values(K).map(k => k.drive.lateral)));
        expect(K.sports.speed[0]).toBe(Math.max(...Object.values(K).map(k => k.speed[0])));
        // The hatchback is the car as it was
        expect(K.hatchback.drive).toEqual({ lateral: 2.5, plan: 2.5, accel: 2, brake: 5, turnIn: 3 });
        expect([K.hatchback.length, K.hatchback.width]).toEqual([Traffic.CONTACT.boxes.car.length, Traffic.CONTACT.boxes.car.width]);
        // Each spawn's kind is its seed's: the same twice, and over many seeds near the shares, on a pass and in a valley
        for (const [stage, column] of [['tremola', 'share'], ['innertkirchen-iseltwald', 'valley']]) {
            const counts = {};
            for (let i = 0; i < 4000; i++) {
                const a = Traffic.spawnOf(stage, i % 2, i, 0.4), b = Traffic.spawnOf(stage, i % 2, i, 0.4);
                expect([a.kind, a.color, a.speed]).toEqual([b.kind, b.color, b.speed]);
                counts[a.kind] = (counts[a.kind] || 0) + 1;
            }
            for (const [name, k] of Object.entries(K)) expect(Math.abs((counts[name] || 0) / 4000 - k[column])).toBeLessThan(0.025);
        }
    });

    test('about half of the riders wave and no driver does, each the same every time, and the riders of a group keep one speed', () => {
        for (const slot of [3, 20]) {
            let waves = 0;
            for (let i = 0; i < 4000; i++) {
                const a = Traffic.spawnOf('tremola', slot, i), b = Traffic.spawnOf('tremola', slot, i);
                expect([a.waves, a.look]).toEqual([b.waves, b.look]);
                if (a.waves) waves++;
            }
            if (slot < 20) expect(waves).toBe(0);
            else expect(Math.abs(waves / 4000 - 0.5)).toBeLessThan(0.03);
        }
        const speeds = [20, 21, 22, 23, 24, 25].map(slot => Traffic.spawnOf('tremola', slot, 5).speed);
        expect(new Set(speeds.slice(0, 3)).size).toBe(1);
        expect(new Set(speeds.slice(3)).size).toBe(1);
        expect(Traffic.spawnOf('tremola', 20, 5).kind).toBe('bike');
    });

    test('one who waves puts the arm up as the player nears, holds it, and takes it down again', () => {
        const poses = [];
        const car = { waves: true, direction: -1, waveArm: { pose: k => poses.push(k) }, carGroup: { visible: true, position: new THREE.Vector3(), rotation: { y: 0 } } };
        const step = z => game.Car.prototype.greet.call(car, DT, { x: 2, z });
        // (the car faces +z: the player comes from ahead, at 200 m, 40 m, and is then past it)
        for (let i = 0; i < 60; i++) step(200);
        expect(poses.length).toBe(0);
        for (let i = 0; i < 60; i++) step(40);
        expect(poses[poses.length - 1]).toBeCloseTo(1, 6);
        for (let i = 0; i < 60; i++) step(-20);
        expect(poses[poses.length - 1]).toBe(0);
        // One who does not wave never moves the arm
        const still = poses.length;
        car.waves = false;
        for (let i = 0; i < 60; i++) step(40);
        expect(poses.length).toBe(still);
    });
});

describe('the kinds and their models', () => {
    test('a kind with its own model (CarModels.LAYOUT) has that model\'s size, and the others fall back to a model there is', () => {
        const CarModels = new Function('SceneAssets', 'THREE', `${loadScript('carmodels.js')}\nreturn CarModels;`)({ loadModel: () => Promise.reject(new Error('not in a test')) }, THREE);
        for (const [name, spec] of Object.entries(Traffic.KINDS)) {
            expect(CarModels.CARS[spec.model]).toBeDefined();
            if (name === 'hatchback' || name === 'van' || !CarModels.LAYOUT[name]) continue;
            const layout = CarModels.LAYOUT[name];
            expect(Math.abs(spec.length - layout.length)).toBeLessThan(0.15);
            expect(Math.abs(spec.width - layout.width)).toBeLessThan(0.1);
        }
    });
});

describe.each(stagesFor(ALL_STAGES))('the kinds on %s', (id) => {
    test('two groups of three riders come the other way, and the traffic steps with them in it', async () => {
        const env = await loadStage(id);
        const traffic = new Traffic(new THREE.Scene(), env, game.CHARACTERS[0].name);
        traffic.dropCrew();
        const riders = traffic.cars.filter(car => car.vehicleKind === 'bike');
        expect(riders.length).toBe(6);
        expect(riders.every(car => car.direction === -1)).toBe(true);
        const at = env.route.sample(env.startS + 40, {});
        const player = new THREE.Vector3(at.x, at.y, at.z), before = riders.map(car => sOf(env.route, car));
        for (let i = 0; i < 300; i++) traffic.update(DT, player, 0);
        riders.forEach((car, i) => expect(sOf(env.route, car)).toBeLessThan(before[i] + 1e-6));
        for (let g = 0; g < 2; g++) for (let k = 1; k < 3; k++) {
            expect(Math.abs(sOf(env.route, riders[3 * g + k]) - sOf(env.route, riders[3 * g + k - 1]))).toBeGreaterThan(4);
        }
    }, 240000);

    test('every kind keeps its box on the carriageway at every 2 m of the ride', async () => {
        const env = await loadStage(id);
        const route = env.route;
        const traffic = new Traffic(new THREE.Scene(), env, game.CHARACTERS[0].name);
        traffic.dropCrew();
        const Car = traffic.cars[0].constructor;
        const worst = {};
        const hint = {}, p = {};
        const from = env.stage ? env.stage.from || 0 : 0;
        for (const kind of Object.keys(Traffic.KINDS)) {
            for (const direction of [-1, 1]) {
                const car = new Car(new THREE.Scene(), env, { direction, speed: 8, startSegment: 0, kind });
                car.kindLine = Traffic.lineFor(route, kind, direction);
                const box = {};
                let most = { over: -Infinity }, works = { over: -Infinity };
                const half = Traffic.KINDS[kind].length / 2;
                for (let s = from + 10; s < env.endS - 10; s += 2) {
                    putAt(car, route, s);
                    Traffic.boxOf(car, box);
                    const fx = Math.sin(box.yaw), fz = Math.cos(box.yaw);
                    for (const [al, ac] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                        const x = box.x + fx * box.halfLength * al + fz * box.halfWidth * ac;
                        const z = box.z + fz * box.halfLength * al - fx * box.halfWidth * ac;
                        route.project(x, z, hint, p);
                        if (!(p.index >= 0)) continue;
                        hint.index = p.index;
                        const over = Math.abs(p.lateral) - p.width / 2;
                        const site = env.roadworks && env.roadworks.siteAt(s, half + 2);
                        if (site && over > works.over) works = { over: +over.toFixed(2), s: Math.round(s) };
                        if (!site && over > most.over) most = { over: +over.toFixed(2), s: Math.round(s) };
                    }
                }
                car.remove();
                worst[`${kind} ${direction > 0 ? 'up' : 'down'}`] = most;
                worst[`${kind} ${direction > 0 ? 'up' : 'down'} works`] = works;
            }
        }
        stats[id] = worst;
        console.log(id, JSON.stringify(worst));
        // (the car as it always was stands over by up to 0.21 m in a few bends: no kind stands over by more than it)
        const car = Math.max(worst['hatchback down'].over, worst['hatchback up'].over, worst['hatchback down works'].over, worst['hatchback up works'].over);
        const failing = Object.entries(worst).filter(([name, w]) => w.over > Math.max(LONG_WORKS.test(name) ? COACH_WORKS_M : LONG_BEND.test(name) ? COACH_BEND_M : EDGE_SLACK_M, car + KIND_SLACK_M));
        expect(failing).toEqual([]);
    }, 900000);
});

describe('a coach at a hairpin', () => {
    test('takes it across the middle while a rider coming the other way waits before it, and nothing meets', async () => {
        const env = await loadStage('tremola');
        const route = env.route;
        if (env.roadworks) env.roadworks.reset();
        const zones = Traffic.wideZones(route, 'coach', -1);
        expect(zones.length).toBeGreaterThan(3);
        const traffic = new Traffic(new THREE.Scene(), env, game.CHARACTERS[0].name);
        const Car = traffic.cars[0].constructor;
        traffic.cars.forEach(car => car.remove());
        traffic.cars = [];
        // One rider of the crew, the rest gone; the group does not steer it
        const rider = traffic.motorcycles[0];
        traffic.motorcycles.slice(1).forEach(bike => bike.remove());
        traffic.motorcycles = [rider];
        traffic.group = null;
        const zone = zones[Math.floor(zones.length / 2)];
        const coach = new Car(traffic.scene, env, { direction: -1, speed: 6, startSegment: 0, kind: 'coach' });
        coach.kindLine = Traffic.lineFor(route, 'coach', -1);
        putAt(coach, route, zone.s1 + 30);
        traffic.cars.push(coach);
        putAt(rider, route, zone.s0 - 60);
        let waited = 0, met = 0, through = false;
        for (let f = 0; f < 60 * 90 && !through; f++) {
            traffic.update(DT, new THREE.Vector3(1e6, 0, 1e6), null, null);
            const cs = sOf(route, coach), rs = sOf(route, rider);
            const coachIn = cs - coach.half < zone.s1 && cs + coach.half > zone.s0;
            const riderIn = rs + 1.1 > zone.s0 && rs - 1.1 < zone.s1;
            if (coachIn && !riderIn && rs < zone.s0) waited++;
            if (coachIn && riderIn) met++;
            expect(traffic.overlaps()).toHaveLength(0);
            through = rs > zone.s1 + 5 && cs < zone.s0 - coach.half;
        }
        console.log('coach at a hairpin', JSON.stringify({ zone, waited, met, through }));
        expect(through).toBe(true);
        expect(waited).toBeGreaterThan(30);
        expect(met).toBe(0);
    }, 600000);
});

describe('a car going the group\'s way', () => {
    test('the riders of the group pass it by their pass rule, and nothing is ever in anything else', async () => {
        const env = await loadStage('tremola');
        const route = env.route;
        if (env.roadworks) env.roadworks.reset();
        const traffic = new Traffic(new THREE.Scene(), env, game.CHARACTERS[0].name);
        const Car = traffic.cars[0].constructor;
        traffic.cars.forEach(car => car.remove());
        traffic.cars = [];
        // The group on the straight to s 2600 (tests/unit/world-contact.test.js rides it too), a slow car ahead
        const from = 2380;
        traffic.motorcycles.forEach((bike, k) => putAt(bike, route, from - 12 * k));
        const car = new Car(traffic.scene, env, { direction: 1, speed: 5, startSegment: 0, kind: 'hatchback' });
        car.kindLine = Traffic.lineFor(route, 'hatchback', 1);
        putAt(car, route, from + 60);
        traffic.cars.push(car);
        // (no spawns: the car stays the one put there)
        traffic.spawns = null;
        let worst = 0, passes = 0;
        // (the riders ask for the pass every second they may: their keenness (own.passPerS) is a chance and the straight is
        // short, so the rule's guards are what this tests)
        for (let f = 0; f < 60 * 120; f++) {
            traffic.update(DT, new THREE.Vector3(1e6, 0, 1e6), null, null);
            if (f === 0) for (const ride of traffic.group.riders) ride.own = { ...ride.own, passPerS: 1000 };
            worst = Math.max(worst, traffic.overlaps().length);
            const cs = sOf(route, car);
            passes = traffic.motorcycles.filter(bike => sOf(route, bike) > cs + 6).length;
            if (passes === traffic.motorcycles.length) break;
        }
        console.log('group past a car', JSON.stringify({ passes, riders: traffic.motorcycles.length, carS: Math.round(sOf(route, car)), events: traffic.group && traffic.group.events }));
        expect(worst).toBe(0);
        expect(passes).toBeGreaterThanOrEqual(1);
    }, 600000);
});
