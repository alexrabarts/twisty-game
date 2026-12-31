// The sports cars of a world's traffic (js/world/fastcars.js): faster than the rest, by whoever holds them up with nobody
// coming, and one races the player for a while.
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const scripts = ['crashphysics.js', 'mirrors.js', 'damage.js', 'tumble.js', 'ragdoll.js', 'crashwalls.js', 'wreck.js', 'world/fastcars.js', 'world/roadwrecks.js'];
const game = loadGame(undefined, [], { 'world/cyclists.js': [loadScript('world/cyclists.js'), ...scripts.map(loadScript), 'globalThis.fastScripts = { FastCars, RoadWrecks };'].join('\n;\n') });
const { THREE, Traffic, WorldEnvironment } = game, { FastCars, RoadWrecks } = globalThis.fastScripts;
const DT = 1 / 30, STAGE = process.env.WORLD_STAGES || 'furka-hospental';

describe(`the sports cars on ${STAGE}`, () => {
    let made = null;
    const start = async (seed = 4711) => {
        Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        made = made || await (async () => { const scene = new THREE.Scene(); return { scene, env: await WorldEnvironment.load(scene, { id: STAGE, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' }) }; })();
        const traffic = new Traffic(made.scene, made.env, null);
        traffic.dropCrew();
        return { ...made, traffic, route: made.env.route };
    };
    const put = (route, v, s, speed) => {
        const u = route.toUnits(s);
        v.currentSegment = Math.floor(u); v.segmentProgress = u - Math.floor(u);
        v.currentSpeed = speed; v.aside = 0; v.waiting = v.wrapped = false;
        v.updatePosition();
    };
    const sOf = (route, v) => route.fromUnits(v.currentSegment + v.segmentProgress);
    const rider = (env, s, speed) => {
        const lane = env.route.laneCurve(env.route.toUnits(s), 1, 0, 0, {});
        return { position: new THREE.Vector3(lane.x, lane.y, lane.z), yawAngle: lane.heading, speed, crashed: false, projection: null, velocity: new THREE.Vector3(), worldCrash() { this.crashed = true; } };
    };

    test('they are faster than the rest', () => {
        const K = Traffic.KINDS, fast = Object.values(K).filter(kind => kind.fast), rest = Object.values(K).filter(kind => !kind.fast);
        expect(fast.length).toBe(8);
        expect(Math.min(...fast.map(kind => kind.speed[0]))).toBeGreaterThan(1.5 * Math.max(...rest.map(kind => kind.speed[0] + kind.speed[1])));
    });

    test('one behind a slow car waits while somebody comes, then goes by and is back on its side', async () => {
        const { traffic, route, env } = await start();
        if (traffic.cyclists) { traffic.cyclists.dispose(); traffic.cyclists = null; }
        // The straightest place of the leg
        const fast = traffic.fast; let s = env.startS + 600;
        while (s < env.endS - 700 && !fast.open(s, 1, 330)) s += 10;
        expect(s).toBeLessThan(env.endS - 700);
        const slow = traffic.cars.find(car => car.vehicleKind && !car.spec.fast && !car.spec.wide && car.vehicleKind !== 'bike');
        slow.direction = 1; slow.kindLine = Traffic.lineFor(route, slow.vehicleKind, 1);
        const at = traffic.cars.findIndex(car => car !== slow), spawn = { kind: 'flatsix', color: 0x111214, speed: 22, draw: Math.random, look: 1 };
        traffic.cars[at].remove();
        const car = traffic.cars[at] = traffic.worldCar(spawn, route.toUnits(s - 25), Math.random, 1);
        const other = traffic.cars.find(one => one !== car && one !== slow && one.vehicleKind !== 'bike' && !one.spec.wide && one.direction < 0);
        traffic.cars.forEach(one => { if (![car, slow, other].includes(one)) { one.waiting = true; one.carGroup.visible = false; } });
        traffic.respawnWorldCars = () => {};
        put(route, slow, s, 8); put(route, car, s - 25, 12); put(route, other, s + 85, 9);
        slow.baseSpeed = 8; other.baseSpeed = 9;
        const player = rider(env, s - 1200, 0);
        let outAt = null, metAt = null, most = 0, k = 0;
        for (; k < 30 * 40 && !(sOf(route, car) - sOf(route, slow) > 40); k++) {
            traffic.update(DT, player.position, Math.floor(route.toUnits(s - 1200)), player);
            if (outAt === null && car.pass) outAt = k * DT;
            if (metAt === null && sOf(route, other) < sOf(route, car)) metAt = k * DT;
            most = Math.max(most, Math.abs(car.aside || 0));
            expect(traffic.overlaps()).toEqual([]);
        }
        process.stderr.write(`pass: out at ${outAt}, met the other at ${metAt}, by after ${(k * DT).toFixed(1)} s, ${most.toFixed(2)} m over, ${JSON.stringify(fast.count)}\n`);
        expect(metAt).not.toBe(null);
        expect(outAt).toBeGreaterThan(metAt - 0.5);
        expect(fast.count.done).toBe(1);
        for (let i = 0; i < 60; i++) traffic.update(DT, player.position, Math.floor(route.toUnits(s - 1200)), player);
        expect(Math.abs(car.aside)).toBeLessThan(0.06);
    }, 240000);

    test('along a ride they pass, one races the player, and none is in another', async () => {
        const { traffic, route, env } = await start(Number(process.env.SEED) || 77), { fast } = traffic;
        let s = env.startS + 60, bad = 0, near = 0, crashed = 0, ahead = 0, behind = 0;
        const why = {};
        const lane = {}, player = rider(env, s, 0);
        for (let k = 0; k < 30 * 420 && s < env.endS - 500; k++) {
            // (a rider at 20 m/s, slower in a bend, on its own side; put past whoever holds it up)
            route.laneCurve(route.toUnits(s), 1, 0, 0, lane);
            const speed = Math.min(20, Math.sqrt(6 / Math.max(Math.abs(lane.curvature), 1e-4)));
            player.speed += Math.max(-7 * DT, Math.min(4 * DT, speed - player.speed));
            s += player.speed * DT;
            const up = () => traffic.cars.find(car => !car.waiting && car.direction > 0 && Math.abs(sOf(route, car) - s - 5) < 13 && !(car.race && car.currentSpeed > 3 && (sOf(route, car) < s || car.currentSpeed > player.speed - 1)));
            for (let one = up(); one; one = up()) s = sOf(route, one) + 9;
            route.laneCurve(route.toUnits(s), 1, 0, 0, lane);
            player.position.set(lane.x, lane.y, lane.z); player.yawAngle = lane.heading; player.crashed = false;
            const event = traffic.update(DT, player.position, Math.floor(route.toUnits(s)), player);
            if (event && event.hit) { crashed++; const c = event.car; why[`${(sOf(route, c) - s).toFixed(1)} m on at ${c.currentSpeed.toFixed(0)}, player ${player.speed.toFixed(0)}: ${c.vehicleKind} ${c.direction} aside ${(c.aside || 0).toFixed(1)} ${c.pass ? c.pass.phase : c.lapse ? c.lapse.kind : ''}`] = 1; }
            // (but the traffic's own accidents: one that drifts into another, js/world/roadwrecks.js)
            for (const { a, b } of traffic.overlaps().filter(({ a, b }) => !a.lapse && !b.lapse)) { bad++; why[[a, b].map(v => (v.vehicleKind || 'x') + v.direction + (v.pass ? v.pass.phase : '') + (v.lapse ? v.lapse.kind : '')).join(' in ')] = 1; }
            const racer = traffic.cars.find(car => car.race);
            expect(traffic.cars.filter(car => car.race).length).toBeLessThan(2);
            if (racer) { const off = sOf(route, racer) - s; if (Math.abs(off) < 70) { near += DT; if (off > 0) ahead += DT; else behind += DT; } }
        }
        process.stderr.write(`ride to ${(s - env.startS).toFixed(0)} m: ${JSON.stringify(fast.count)}, beside the player ${near.toFixed(0)} s (${behind.toFixed(0)} behind, ${ahead.toFixed(0)} ahead), ${bad} overlaps, ${crashed} hits ${JSON.stringify(why)}; ${JSON.stringify(traffic.wrecks.count)}\n`);
        expect(fast.count.done).toBeGreaterThan(0);
        expect(fast.count.races).toBeGreaterThan(0);
        expect(bad).toBe(0);
        expect(crashed).toBe(0);
    }, 400000);
});
