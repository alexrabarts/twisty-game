// The traffic's own accidents (js/world/roadwrecks.js): two that meet hard are a wreck that stays, the others go round it
// or stand before it, the player can run into it, and it is gone once the player is past.
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

// (with the crash's own scripts, which the shared set leaves out)
const crash = ['crashphysics.js', 'mirrors.js', 'damage.js', 'tumble.js', 'ragdoll.js', 'crashwalls.js', 'wreck.js', 'world/roadwrecks.js'];
const game = loadGame(undefined, [], { 'world/cyclists.js': [loadScript('world/cyclists.js'), ...crash.map(loadScript), 'globalThis.crashScripts = { Wreck, RoadWrecks };'].join('\n;\n') });
const { THREE, Traffic, WorldEnvironment } = game, { Wreck, RoadWrecks } = globalThis.crashScripts;
const DT = 1 / 30;

describe('on the road', () => {
    const made = {};
    const world = async id => made[id] || (made[id] = await (async () => {
        const scene = new THREE.Scene();
        return { scene, env: await WorldEnvironment.load(scene, { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' }) };
    })());
    const start = async (crew = false, id = 'furka-hospental') => {
        let seed = 4711;
        Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const { scene, env } = await world(id), traffic = new Traffic(scene, env, null);
        if (!crew) traffic.dropCrew();
        return { scene, env, traffic, wrecks: traffic.wrecks, route: env.route };
    };
    const rider = (env, s, speed = 0) => {
        const lane = env.route.laneCurve(env.route.toUnits(s), 1, 0, 0, {});
        return { position: new THREE.Vector3(lane.x, lane.y, lane.z), yawAngle: lane.heading, speed, crashed: false, projection: null, said: [], velocity: new THREE.Vector3(), worldCrash(cause) { this.said.push(cause); this.crashed = true; } };
    };
    const step = ({ traffic, env }, player, s) => traffic.update(DT, player.position, Math.floor(env.route.toUnits(s)), player);
    const put = (route, v, s, speed, aside = 0) => {
        const u = route.toUnits(s);
        v.currentSegment = Math.floor(u); v.segmentProgress = u - Math.floor(u);
        v.currentSpeed = speed; v.aside = aside; v.waiting = v.wrapped = false;
        v.updatePosition();
    };
    // Two cars head on at s, and the rest of them out of the way
    const collide = ride => {
        const { traffic, wrecks, route, env } = ride, s = env.startS + 3000, two = [1, -1].map(way => traffic.cars.find(car => car.direction === way && car.vehicleKind !== 'bike' && !(car.spec && car.spec.wide)));
        traffic.cars.forEach((car, i) => { if (!two.includes(car)) put(route, car, car.direction > 0 ? s + 2500 + i * 150 : env.startS + 40 + i * 60, 8); });
        const middle = two.map(car => { put(route, car, s, 9); return wrecks.lineOf(car); }), over = (middle[1] - middle[0]) * 0.9;
        put(route, two[0], s - 1.6, 9, over);
        put(route, two[1], s + 1.6, 9);
        two[0].lapse = { kind: 'drift', of: two[1], t: 1, from: 0, lasts: 2, pace: 1, sees: 9, seen: 0 };
        wrecks.touch(two[0], two[1]);
        return { s, two };
    };

    test('two that meet hard are a wreck: both come to rest on the road and stay, and nothing is in anything else', async () => {
        const ride = await start(), { s, two } = collide(ride), { wrecks, traffic, env } = ride;
        expect(wrecks.count.crashes).toBe(1);
        expect(two.every(car => car.wrecked && car.roadWreck)).toBe(true);
        const player = rider(env, s - 400);
        for (let k = 0; k < 30 * 20; k++) step(ride, player, s - 400);
        expect(wrecks.scenes.length).toBe(1);
        const [scene] = wrecks.scenes;
        expect(scene.asleep).toBe(true);
        for (const one of scene.bodies) {
            expect(Math.hypot(one.group.position.x - scene.v.position.x, one.group.position.z - scene.v.position.z)).toBeLessThan(25);
            expect(one.other.wrecked).toBe(true);
        }
        expect(traffic.overlaps()).toEqual([]);
    }, 120000);

    test('those behind it go round it or stand before it, and it is cleared once the player has passed', async () => {
        const ride = await start(), { s, two } = collide(ride), { wrecks, traffic, env, route } = ride;
        const [own, other] = [1, -1].map(way => traffic.cars.find(car => car.direction === way && !two.includes(car) && !(car.spec && car.spec.wide)));
        put(route, own, s - 150, 8);
        put(route, other, s + 190, 8);
        const player = rider(env, s - 420), sOf = car => route.fromUnits(car.currentSegment + car.segmentProgress);
        const bodies = wrecks.scenes[0].bodies.length;
        for (let k = 0; k < 30 * 110; k++) step(ride, player, s - 420);
        const by = [sOf(own) - s, s - sOf(other)];
        process.stderr.write(`after the wreck: ${by.map(m => m.toFixed(0)).join(', ')} m; off their lines ${[own, other].map(car => (car.aside || 0).toFixed(2))}\n`);
        expect(wrecks.scenes[0].bodies.length).toBe(bodies);
        for (const m of by) expect(m > 5 || m < -4).toBe(true);
        expect(Math.max(...by)).toBeGreaterThan(20);
        for (const car of [own, other]) if ((sOf(car) - s) * car.direction > 40) expect(Math.abs(car.aside || 0)).toBeLessThan(0.05);
        const past = rider(env, s + 230);
        for (let k = 0; k < 30; k++) step(ride, past, s + 230);
        expect(wrecks.scenes.length).toBe(0);
        expect(traffic.cars.some(car => car.wrecked)).toBe(false);
        expect(traffic.overlaps()).toEqual([]);
    }, 240000);

    test('the player who rides into it crashes, and that crash takes the whole of it over', async () => {
        const ride = await start(), { s } = collide(ride), { wrecks, traffic, env, scene } = ride;
        const wait = rider(env, s - 300);
        for (let k = 0; k < 30 * 8; k++) step(ride, wait, s - 300);
        const lies = wrecks.scenes[0].bodies[0], g = lies.group, player = rider(env, s);
        const way = Math.atan2(g.position.x - wait.position.x, g.position.z - wait.position.z);
        Object.assign(player, { yawAngle: way, rodeYaw: way, speed: 14, rodeSpeed: 14, group: new THREE.Group(), environment: null, scrapes: () => false, hitFrom() {} });
        // (up to it, to the first hard touch: it may rub along the other car on its way)
        let event = null;
        for (let far = 8; far > 0 && !(event && event.kind === 'crash'); far -= 0.1) {
            player.speed = 14;
            player.position.set(g.position.x - Math.sin(way) * far, g.position.y, g.position.z - Math.cos(way) * far);
            event = wrecks.contact(player, Traffic.playerBox(player));
        }
        player.group.position.copy(player.position);
        expect(event && event.kind).toBe('crash');
        expect(player.said.length).toBe(1);
        const wreck = new Wreck.Scene(player, { scene, ground: (x, z) => env.ground.groundY(x, z, null), other: player.hitVehicle, traffic });
        expect(wrecks.scenes.length).toBe(0);
        expect(wreck.bodies.length).toBe(2);
        for (let k = 0; k < 120; k++) wreck.step(1 / 60);
        wreck.end();
        expect(traffic.cars.some(car => car.wrecked)).toBe(false);
    }, 120000);

    test('the group rides by a wreck and nobody rides into it', async () => {
        const ride = await start(true), { s } = collide(ride), { wrecks, traffic, env, route } = ride;
        traffic.motorcycles.forEach((bike, i) => { const u = route.toUnits(s - 120 - i * 14); bike.currentSegment = Math.floor(u); bike.segmentProgress = u - Math.floor(u); bike.laneMoving = false; bike.updatePosition(); });
        let at = s - 260;
        for (let k = 0; k < 30 * 60 && at < s - 60; k++) { at += 5 * DT; step(ride, rider(env, at, 5), at); }
        const by = traffic.motorcycles.map(bike => route.fromUnits(bike.currentSegment + bike.segmentProgress) - s);
        process.stderr.write(`the group: ${by.map(m => m.toFixed(0)).join(', ')} m past; ${traffic.motorcycles.filter(bike => bike.wrecked).length} down\n`);
        expect(traffic.motorcycles.some(bike => bike.wrecked)).toBe(false);
        expect(by.filter(m => m > 10).length).toBeGreaterThan(by.length / 2);
        expect(wrecks.scenes.length).toBe(1);
    }, 240000);

    test('the same ride has the same accidents, now and then and not on every bend', async () => {
        const runs = [];
        for (let i = 0; i < 2; i++) {
            // (a leg's traffic is always the same, so one leg is one draw: on this one many cars come close. The Furka's was
            // a quiet draw after the crossover joined the mix, 4 meetings of 14, while five legs together went from 87 to 96)
            const ride = await start(false, 'airolo-lookout'), { wrecks, env } = ride;
            let s = env.startS + 20;
            while (s < env.startS + 9000) { s += 20 * DT; step(ride, rider(env, s, 20), s); }
            runs.push(JSON.stringify([wrecks.count, wrecks.log]));
            expect(wrecks.count.meets).toBeGreaterThan(8);
            expect(wrecks.count.crashes).toBeLessThan(4);
        }
        process.stderr.write(`${runs[0]}\n`);
        expect(runs[1]).toBe(runs[0]);
    }, 240000);
});
