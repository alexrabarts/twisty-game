/**
 * @jest-environment node
 */
// A crash on leg 3's hidden track puts the rider back on the track, not on the ride. The owner: "if i crash on the
// secret road then put me back on that road, not the main road". A restart in a timed ride is in place (Game.
// restartInPlace), and its place is the last place on the ride's carriageway (WorldRun.restartPlace): on the track that
// was the gallery at the track's mouth. On the track (Game.updateTrack: a surface class the world's data marks under
// the bike, held until it is back on the ride) the place is on the track's centre line behind the crash, facing the way
// the rider went, on the drawn ground and the road, clear of a building or a fort (Game.trackRestartPose); the camera
// starts as the track's camera, the 5 s is the same, and the guide's off-route rule is held on the track so it does not
// throw the rider back to the ride 10 s later (.agent/system/world.md, "The track to the forts").
//
// A real Vehicle rides from the ride into the track at 8 m/s (as tests/unit/world-track-mouth.test.js lays the way)
// and 120 m up it, with Game's own methods on a plain object, then crashes.
import { describe, test, expect, beforeAll, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const DT = 1 / 60, G = 9.81, R = 12, SPEED = 8;
const loaded = loadGame();
const { THREE, WorldEnvironment, Vehicle, WorldCamera, WorldSurfaces } = loaded;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const source = readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8');
const classSource = source.slice(0, source.indexOf('Game.RESTART_CLEAR_SEGMENTS = 6;') + 'Game.RESTART_CLEAR_SEGMENTS = 6;'.length);
const callouts = [];
const Game = new Function('THREE', 'WorldCamera', 'WorldSurfaces', 'showCallout', `${classSource}\nreturn Game;`)(
    THREE, WorldCamera, WorldSurfaces, (text, tone) => { const item = [text, tone]; callouts.push(item); return item; }
);

let env, junction, pass, edgeId, way, portalM;
beforeAll(async () => {
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'andermatt-goeschenen', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    junction = env.graph.junctions.find(j => j.id === 'j39');
    pass = junction.passes[0];
    const p = env.route.sample(pass.sIn, {});
    env.update(p, pass.sIn, null, Infinity);
    await env.streamer.settle(p, pass.sIn);
    edgeId = junction.incident.map(i => i.edgeId).find(id => !env.graph.rideEdgeIds.has(id));
    const first = env.graph.samples(edgeId);
    const side = Math.sign(env.ground.locate(first.x[3], first.z[3], null, {}).lateral);
    way = [];
    const off = -4;
    for (let a = -60; a < -R - 2; a += 2) {
        const q = env.route.sample(pass.sIn + a, {});
        way.push({ x: q.x + Math.cos(q.heading) * side * off, z: q.z - Math.sin(q.heading) * side * off, m: a });
    }
    const nx = Math.cos(p.heading) * side, nz = -Math.sin(p.heading) * side, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (let k = 0; k <= 12; k++) {
        const t = (k / 12) * Math.PI / 2, al = -R + R * Math.sin(t), lat = off + R * (1 - Math.cos(t));
        way.push({ x: p.x + fx * al + nx * lat, z: p.z + fz * al + nz * lat, m: -R + t * R });
    }
    let m = way[way.length - 1].m, node = junction.node, edge = env.graph.edge(edgeId);
    for (let hop = 0; hop < 2 && edge; hop++) {
        const e = env.graph.samples(edge.id), forward = edge.a === node;
        for (let j = 1; j < edge.count; j++) {
            const i = forward ? j : edge.count - 1 - j, last = way[way.length - 1];
            if (hop === 0 && Math.abs(env.ground.locate(e.x[i], e.z[i], null, {}).lateral) <= off + R) continue;
            m += Math.hypot(e.x[i] - last.x, e.z[i] - last.z);
            way.push({ x: e.x[i], z: e.z[i], m });
        }
        if (hop === 0) portalM = m;
        node = forward ? edge.b : edge.a;
        edge = env.graph.edges.find(n => n.id !== edge.id && !env.graph.rideEdgeIds.has(n.id) && (n.a === node || n.b === node) && n.count > 30);
    }
}, 600000);

// Game's own methods on a plain object holding the real vehicle, environment and camera
function gameWith(v) {
    const game = Object.create(Game.prototype);
    Object.assign(game, {
        vehicle: v, environment: env, penaltyMs: 0, restarts: 0, score: 800, onTrack: false, trackPoses: [],
        worldCamera: new WorldCamera(env.route, env.ground),
        worldRun: { restartPlace: jest.fn(() => ({ s: pass.sIn - 30, lateral: 1.5 })), noteRestart: jest.fn(), restartAt: jest.fn() },
        addScore(points) { this.score += points; },
        removeRunOverlays: jest.fn(),
        cameraOffset: { x: 0, y: 3, z: -6 }, cameraLateralOffset: 0, cameraLerpFactor: 0.1, camera: { aspect: 16 / 9 },
        snapAtmosphere: jest.fn(),
        atmosphereUnit: s => s / 100
    });
    env.guide.reset();
    env.guide.track = false;
    return game;
}

// Rides the way at SPEED to `untilM` metres along it, slowing for each bend, with Game.updateTrack each frame
function rideUp(game, untilM) {
    const v = game.vehicle;
    const a = way[0], b = way[1];
    v.position.set(a.x, 0, a.z);
    v.yawAngle = Math.atan2(b.x - a.x, b.z - a.z);
    v.findNearestRoadSegment();
    v.position.y = env.ground.groundY(a.x, a.z, null, false, {});
    v.speed = SPEED;
    let k = 0;
    for (let tick = 0; tick < 60 * 120; tick++) {
        const here = v.position;
        for (let q = k; q < Math.min(way.length, k + 60); q++) if (Math.hypot(way[q].x - here.x, way[q].z - here.z) < Math.hypot(way[k].x - here.x, way[k].z - here.z)) k = q;
        if (way[k].m > untilM) break;
        const reach = Math.max(5, Math.min(30, 3 + 0.7 * v.speed));
        let t = k;
        while (t < way.length - 1 && way[t].m - way[k].m < reach) t++;
        const err = wrap(Math.atan2(way[t].x - here.x, way[t].z - here.z) - v.yawAngle);
        const capTan = Math.tan(v.worldPhysics.leanCapDeg * Math.PI / 180) * Math.max(0.01, v.worldMultipliers().lateralFriction);
        const most = Math.min(1 / v.worldPhysics.radiusFloor, G * capTan / Math.max(1, v.speed * v.speed));
        const wanted = Math.max(-most, Math.min(most, 2 * Math.sin(err) / reach));
        const lean = -Math.sign(wanted) * Math.atan(v.speed * v.speed * Math.abs(wanted) / G);
        let bend = 0;
        for (let q = k + 1; q < way.length - 1 && way[q].m - way[k].m < 30; q++) {
            const h1 = Math.atan2(way[q].x - way[q - 1].x, way[q].z - way[q - 1].z), h2 = Math.atan2(way[q + 1].x - way[q].x, way[q + 1].z - way[q].z);
            bend = Math.max(bend, Math.abs(wrap(h2 - h1)) / (Math.hypot(way[q + 1].x - way[q - 1].x, way[q + 1].z - way[q - 1].z) / 2 || 1));
        }
        const target = Math.min(SPEED, 0.8 * Math.sqrt(G * capTan / Math.max(bend, 1e-3)));
        v.update(DT, Math.max(-1, Math.min(1, (v.leanAngle - lean) * 8)), v.speed < target ? 1 : 0, v.speed > target + 0.5 ? 1 : 0, 0);
        if (v.crashed) throw new Error(`crashed riding up at ${Math.round(way[k].m)} m: ${v.crashCause}`);
        game.updateTrack();
    }
    return way[k].m;
}

// The guide's rule as the ride runs it for `seconds` with the bike standing where it is
function guideFor(seconds) {
    let fired = null, warned = false;
    for (let i = 0; i < seconds * 60; i++) {
        const out = env.guide.step({ projection: env.route.project(game0.vehicle.position.x, game0.vehicle.position.z, null, {}), speed: 0, yaw: game0.vehicle.yawAngle, dt: DT });
        if (out) fired = out;
        if (env.guide.cause) warned = true;
    }
    return { fired, warned };
}
let game0;

describe('a crash on the hidden track', () => {
    test('puts the rider back on the track behind the crash, facing up it, as the track\'s camera, with the same 5 s', () => {
        const v = new Vehicle(new THREE.Scene(), null);
        v.environment = env;
        const game = game0 = gameWith(v);
        const reached = rideUp(game, portalM + 120);
        expect(reached).toBeGreaterThan(portalM + 100);
        expect(game.onTrack).toBe(true);
        // (the guide's rule is held on the track: 120 m past the underpass the bike is far off the ride)
        expect(env.route.project(v.position.x, v.position.z, null, {}).distance).toBeGreaterThan(40);
        expect(env.guide.track).toBe(true);
        const crashAt = { x: v.position.x, z: v.position.z, yaw: v.yawAngle };
        const last = game.trackPoses[game.trackPoses.length - 1];
        // The crash: the bike down, sliding off the track onto the land
        v.crashed = true;
        v.position.x += Math.cos(v.yawAngle) * 4;
        v.position.z -= Math.sin(v.yawAngle) * 4;
        game.updateTrack();
        expect(game.onTrack).toBe(true);
        game.restartInPlace('crash');

        // On the track's centre line, on the drawn ground and the road, behind the crash and facing up the track
        const surfaces = env.ground.data.surfaces;
        const c = surfaces.centre(v.position.x, v.position.z, v.position.y, v.yawAngle, {});
        expect(c).not.toBeNull();
        expect(Math.hypot(c.x - v.position.x, c.z - v.position.z)).toBeLessThan(0.01);
        expect(v.position.y).toBeCloseTo(env.ground.groundY(v.position.x, v.position.z, null), 6);
        expect(env.ground.kindAt(v.position.x, v.position.z)).toBe('road');
        expect(env.ground.surfaceAt(v.position.x, v.position.z, v.position.y)).not.toBeNull();
        expect(Math.cos(v.yawAngle - crashAt.yaw)).toBeGreaterThan(0.5);
        expect(wrap(v.yawAngle - c.heading)).toBeCloseTo(0, 6);
        const back = Math.hypot(last.x - v.position.x, last.z - v.position.z);
        expect(back).toBeGreaterThanOrEqual(env.physics.restartBackM - 2.5);
        expect(back).toBeLessThan(env.physics.restartBackM + 6);
        expect(v.speed).toBe(0);
        expect(v.crashed).toBe(false);
        // The ride's place was not read, and its progress not moved
        expect(game.worldRun.restartPlace).not.toHaveBeenCalled();
        expect(game.worldRun.restartAt).not.toHaveBeenCalled();
        // The same cost and counts, and the crash call-out
        expect(game.penaltyMs).toBe(Game.RESTART_PENALTY_MS);
        expect(game.restarts).toBe(1);
        expect(game.worldRun.noteRestart).toHaveBeenCalledTimes(1);
        expect(callouts[callouts.length - 1]).toEqual([Game.WORLD_RESTART_TEXT.crash, 'info']);
        // The camera starts as the track's camera: on its first frame directly behind the bike, no cut from the ride's
        expect(game.onTrack).toBe(true);
        expect(game.worldCamera.onTrack).toBe(true);
        v.syncWorldSurface();
        const input = game.worldCameraInput(v.position, { type: 'near' }, 0.1);
        expect(input.track).toBe(true);
        game.worldCamera.update(input, DT);
        expect(game.worldCamera.onTrack).toBe(true);
        expect(game.worldCamera.yaw).toBeCloseTo(v.yawAngle, 9);
        // (the camera reads where the bike is now, not the place the fall began: Vehicle.reset drops the drawn place)
        expect(v.renderPosition).toBeNull();
        // And no off-route rule: 15 s standing there say nothing and put the rider nowhere
        const said = guideFor(15);
        expect(said.fired).toBeNull();
        expect(said.warned).toBe(false);
    }, 600000);

    test('a place inside a building or a fort is passed over for one further back', () => {
        const v = new Vehicle(new THREE.Scene(), null);
        v.environment = env;
        const game = gameWith(v);
        rideUp(game, portalM + 80);
        const kept = game.trackPoses.slice();
        const plain = game.trackRestartPose();
        game.trackPoses = kept.slice();
        // (a solid over the plain place)
        const houseAt = env.scenery.houseAt;
        env.scenery.houseAt = (x, z, margin) => (Math.hypot(x - plain.x, z - plain.z) < 3 + (margin || 0) ? {} : null);
        try {
            const moved = game.trackRestartPose();
            expect(moved).not.toBeNull();
            expect(Math.hypot(moved.x - plain.x, moved.z - plain.z)).toBeGreaterThan(3);
        } finally {
            env.scenery.houseAt = houseAt;
        }
    }, 600000);
});

describe('a crash on the ride', () => {
    test('a reset drops the drawn place, so the camera\'s first frame after any restart reads the bike where it is put', () => {
        const v = new Vehicle(new THREE.Scene(), null);
        v.renderPosition = new THREE.Vector3(10, 20, 30);
        v.renderYawAngle = 1;
        v.reset();
        expect(v.renderPosition).toBeNull();
        expect(v.renderYawAngle).toBeUndefined();
    });

    test('is unchanged: the rider goes back to the ride\'s place, and the ride\'s camera', () => {
        const v = new Vehicle(new THREE.Scene(), null);
        v.environment = env;
        const game = gameWith(v);
        rideUp(game, -20);
        expect(game.onTrack).toBe(false);
        expect(game.trackPoses.length).toBe(0);
        game.worldCamera.reset = jest.fn(game.worldCamera.reset.bind(game.worldCamera));
        v.crashed = true;
        game.restartInPlace('crash');
        expect(game.worldRun.restartPlace).toHaveBeenCalledTimes(1);
        expect(game.worldRun.restartAt).toHaveBeenCalledWith(pass.sIn - 30);
        const p = env.route.sample(pass.sIn - 30, {});
        expect(v.yawAngle).toBeCloseTo(p.heading, 9);
        expect(Math.hypot(v.position.x - (p.x + 1.5 * Math.cos(p.heading)), v.position.z - (p.z - 1.5 * Math.sin(p.heading)))).toBeLessThan(1e-6);
        expect(game.worldCamera.reset).toHaveBeenCalledWith(p.heading);
        expect(game.worldCamera.onTrack).toBe(false);
        expect(game.penaltyMs).toBe(Game.RESTART_PENALTY_MS);
        expect(env.guide.track).toBe(false);
    }, 600000);
});
