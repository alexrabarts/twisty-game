// Rides into the end stop of one stage with cars, motorcycles and cyclists on the road near it, put where they are in
// the way: coming the other way at eight places before the turn-in, and in the group's own lane. Steps the vehicles
// as the game does (SceneTraffic) at 30 frames a second and reads every overlap of a bike with a vehicle, moving or
// parked. Its own node process, as the other world sweeps (tests/unit/world-scene-traffic.test.js).
//   node tests/helpers/world-scene-traffic.mjs <stage>
// prints {stage, runs, vehicles, taken, seenTaken, frozen, planMs, problems: [...], parked: [...]}
import { loadGame, loadScript, gameMethods } from './load-game.js';
import { diskFetch } from './world-fetch.js';

// (metres back from the turn-in, or from the end of the traffic's own range where that comes first: the game has none past it)
const BACK_M = [3, 8, 15, 24, 34, 45, 58, 75];

export async function sceneTraffic(id) {
    const game = loadGame(undefined, []);
    const { THREE, WorldEnvironment, Traffic, SceneTraffic } = game;
    const { EndShot, StopScene } = new Function('THREE', 'Vehicle', 'WorldPhysics', 'CHARACTERS', 'CarPark', 'ParkedCars', `${loadScript('world/endshot.js')}\n${loadScript('world/lanepilot.js')}\n${loadScript('world/stopscene.js')}\nreturn { EndShot, StopScene };`)(THREE, game.Vehicle, game.WorldPhysics, game.CHARACTERS, game.CarPark, game.ParkedCars);
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, search: '', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const stop = StopScene.stopAt(env), route = env.route;
    if (!stop) return { stage: id, error: 'no stop' };
    for (const s of [stop.s - 250, stop.s - 60, stop.s]) {
        const p = route.sample(Math.max(0, Math.min(route.length, s)), {});
        env.update(p, s, null, Infinity);
        await env.streamer.settle(p, s);
    }
    const { endShotInputs } = gameMethods(['endShotInputs'], { environment: env, camera: { aspect: 16 / 9 } }, { StopScene, window: { innerWidth: 1600, innerHeight: 900 }, WorldData: game.WorldData, CarPark: game.CarPark });
    const out = { stage: id, runs: 0, vehicles: 0, taken: 0, seenTaken: 0, frozen: 0, planMs: 0, problems: [], parkedSeen: 0, parked: [] };
    const box = {}, own = {};
    for (const speed of [12, 20]) {
        const line = Math.max(env.endS, Math.min(route.length, stop.s - EndShot.handoverM(speed)));
        const at = (s, lane) => { const p = route.sample(s, {}), l = -p.width / 4 + lane; return { x: p.x + l * Math.cos(p.heading), z: p.z - l * Math.sin(p.heading), heading: p.heading }; };
        const p0 = at(line, 0);
        const riders = [0, 15, 30, 45, 60, 75].map((gap, k) => {
            const q = at(line - gap, k ? (k % 2 ? 0.8 : -0.8) : 0);
            return { bike: { character: { id: k ? `crew${k}` : 'player' } }, s: line - gap, player: !k, at: q, speed: k ? 15 : speed, yaw: q.heading, lean: 0 };
        });
        const camera = { offset: { x: -Math.sin(p0.heading) * 6, y: 3, z: -Math.cos(p0.heading) * 6 }, yaw: p0.heading + Math.PI, pitch: -0.18, roll: 0, fov: 70 };
        const scene = new StopScene({ ...endShotInputs(stop), stop, route, riders, camera, physics: env.physics, defer: true });
        const hz = 30, frames = Math.ceil(scene.ride.frames / scene.ride.hz * hz) + hz * 5;
        const bikes = (t, k) => { const q = EndShot.trackAt(scene.ride, k, t, own); return Traffic.box(q.x, q.z, q.heading, Traffic.sizeOf('bike'), {}); };
        // (the vehicles that stand parked at the stop: the bikes' ways lead round them)
        const parked = ((env.carPark && env.carPark.solids) || []).filter(w => w.parked);
        out.parkedSeen = parked.length;
        for (const w of parked) {
            const b = { x: w.x, z: w.z, yaw: w.heading, halfLength: w.along / 2, halfWidth: w.across / 2 };
            for (let k = 0; k < scene.riders.length; k++) for (let f = 0; f < frames; f++) {
                const deep = Traffic.overlap(b, bikes(f / hz, k));
                if (deep > 0.02) { out.parked.push(`${speed} m/s: bike ${k} is ${deep.toFixed(2)} m in the ${w.label} at ${(f / hz).toFixed(1)} s (${w.x.toFixed(1)}, ${w.z.toFixed(1)})`); break; }
            }
        }
        for (let run = 0; run < BACK_M.length; run++) {
            const traffic = new Traffic(new THREE.Scene(), env, null);
            traffic.playerAt = new THREE.Vector3(p0.x, route.sample(line, {}).y, p0.z);
            // (one vehicle coming the other way at this run's place and another behind it, and one ahead of the player)
            const coming = traffic.cars.filter(car => car.direction < 0), ahead = traffic.cars.filter(car => car.direction > 0);
            const put = (car, s) => {
                const u = route.toUnits(Math.max(1, Math.min(route.length - 1, s)));
                Object.assign(car, { currentSegment: Math.floor(u), segmentProgress: u - Math.floor(u), currentSpeed: Math.min(car.baseSpeed, 12), laneMoving: true });
                car.updatePosition();
                car.carGroup.visible = true;
            };
            const endS = Math.min(stop.s, route.fromUnits(Math.min(route.unitCount - 1, env.endSegment + 16))), near = [];
            const add = (car, s) => { if (car && s < endS && !near.includes(car)) { near.push(car); put(car, s); } };
            add(coming[run % coming.length], endS - BACK_M[run]);
            add(coming[(run + 3) % coming.length], endS - BACK_M[run] - 20);
            add(ahead[run % ahead.length], run % 2 ? line + 7 + run * 3 : line - 22 - run * 8);
            const rider = traffic.cyclists && traffic.cyclists.list[0], riderS = run % 2 ? endS - 4 - run * 5 : line + 5 + run * 3;
            if (rider && riderS < endS) {
                rider.s = riderS;
                rider.speed = 4;
                traffic.cyclists.stand(rider, 0, true);
                near.push(rider);
            }
            // (the car park's own cars and the other vehicles where they were)
            const boxOf = v => (v.carGroup ? Traffic.boxOf(v, {}) : Traffic.box(v.root.position.x, v.root.position.z, v.root.rotation.y, v.size, {}));
            const still = near.map(boxOf);
            const meets = b => scene.riders.some((r, k) => { for (let f = 0; f < frames; f++) if (Traffic.overlap(b, bikes(f / hz, k)) > 0) return true; return false; });
            out.frozen += still.filter(meets).length;
            const t0 = performance.now();
            const plan = new SceneTraffic(scene, traffic, route);
            out.planMs = Math.max(out.planMs, performance.now() - t0);
            out.runs++;
            out.vehicles += near.length;
            const gone = plan.movers.filter(m => m.gone);
            out.taken += gone.length;
            // (one taken off in the camera's view goes from the picture)
            for (const m of gone) {
                const b = boxOf(m.vehicle), dx = b.x - (p0.x + camera.offset.x), dz = b.z - (p0.z + camera.offset.z);
                if (Math.sin(p0.heading) * dx + Math.cos(p0.heading) * dz > 0) { out.seenTaken++; out.gone = [...(out.gone || []), `${speed} m/s run ${run}: ${m.cyclist ? 'cyclist' : m.vehicle.vehicleKind} ${m.direction > 0 ? 'ahead' : 'coming'} ${(Math.hypot(b.x - p0.x, b.z - p0.z)).toFixed(0)} m off`]; }
            }
            const all = plan.movers.map(m => m.vehicle), last = new Map();
            for (let f = 0; f < frames; f++) {
                plan.step(f / hz, traffic.playerAt);
                const boxes = all.filter(v => (v.carGroup || v.root).visible).map(v => [v, boxOf(v)]);
                for (let k = 0; k < scene.riders.length; k++) {
                    const b = bikes(f / hz, k);
                    for (const [v, w] of boxes) if (Traffic.overlap(w, b) > 0) out.problems.push(`${speed} m/s run ${run}: bike ${k} in a ${v.vehicleKind || 'cyclist'} at ${(f / hz).toFixed(1)} s`);
                }
                for (let i = 0; i < boxes.length; i++) for (let j = 0; j < i; j++) if (near.includes(boxes[i][0]) && near.includes(boxes[j][0]) && Traffic.overlap(boxes[i][1], boxes[j][1]) > 0.05) out.cars = (out.cars || 0) + 1;
                // (from one frame it is drawn in to the next: one that was out of sight in between has driven on)
                for (const v of last.keys()) if (!boxes.some(b => b[0] === v)) last.delete(v);
                for (const [v, w] of boxes) {
                    const q = last.get(v);
                    if (q && Math.hypot(q.x - w.x, q.z - w.z) > 1.6) out.problems.push(`${speed} m/s run ${run}: a ${v.vehicleKind || 'cyclist'} jumps ${Math.hypot(q.x - w.x, q.z - w.z).toFixed(1)} m at ${(f / hz).toFixed(1)} s`);
                    last.set(v, w);
                }
            }
        }
    }
    out.problems = [...new Set(out.problems.map(p => p.replace(/ at [\d.]+ s$/, '')))];
    out.planMs = Math.round(out.planMs);
    return out;
}

if (process.argv[1] && process.argv[1].endsWith('world-scene-traffic.mjs')) console.log(JSON.stringify(await sceneTraffic(process.argv[2])));
