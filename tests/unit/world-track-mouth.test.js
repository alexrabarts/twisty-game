/**
 * @jest-environment node
 */
// The forts' track leaves leg 3's gallery at j39 in a tube of its own (an underpass of 38 m that turns 90 degrees
// 10 m in), and the ride's tube rock was a wall over the whole of it: a rider who turned into the drawn mouth crashed
// against nothing drawn ("Crashed, back on the road"). The ride's rock is now that side road out to its own tube's
// walls (WorldGround.sideTubeAt), and a side road past the tube's walls is that road at any height; the rock stays a
// wall everywhere else along the gallery, and the side tube's own walls stand where they are drawn
// (.agent/system/world.md, "The track to the forts").
//
// A real Vehicle rides from the ride into the track at 5 and 10 m/s, as a rider would: along the far side of the ride,
// across it on a quarter circle of 12 m into the mouth, through the underpass and up the lane, slowing for each bend to what
// its lean holds there. Held: no crash, no step in a wall's zone, and the bike on the track 60 m past the far portal.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const DT = 1 / 60, G = 9.81, R = 12;
const game = loadGame();
const { THREE, WorldEnvironment, Vehicle } = game;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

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
    // Along the far side of the ride (4 m out), then a quarter circle of radius R across it into the mouth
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
    // Then the underpass from its third row and the lane on from its far portal
    let m = way[way.length - 1].m, node = junction.node, edge = env.graph.edge(edgeId);
    for (let hop = 0; hop < 2 && edge; hop++) {
        const e = env.graph.samples(edge.id), forward = edge.a === node;
        for (let j = 1; j < edge.count; j++) {
            const i = forward ? j : edge.count - 1 - j, last = way[way.length - 1];
            // (the underpass's rows the quarter circle has already crossed, in the ride's band, are passed)
            if (hop === 0 && Math.abs(env.ground.locate(e.x[i], e.z[i], null, {}).lateral) <= off + R) continue;
            m += Math.hypot(e.x[i] - last.x, e.z[i] - last.z);
            way.push({ x: e.x[i], z: e.z[i], m });
        }
        if (hop === 0) portalM = m;
        node = forward ? edge.b : edge.a;
        edge = env.graph.edges.find(n => n.id !== edge.id && !env.graph.rideEdgeIds.has(n.id) && (n.a === node || n.b === node) && n.count > 30);
    }
}, 600000);

// Rides the way at `speed`, slowing for the tightest bend of the next 30 m: {crash, walls, reachedM, onSide}
async function ride(speed) {
    const v = new Vehicle(new THREE.Scene(), null);
    v.environment = env;
    const a = way[0], b = way[1];
    v.position.set(a.x, 0, a.z);
    v.yawAngle = Math.atan2(b.x - a.x, b.z - a.z);
    v.findNearestRoadSegment();
    v.position.y = env.ground.groundY(a.x, a.z, null, false, {});
    v.speed = speed;
    const out = { crash: null, walls: 0, reachedM: null, onSide: false };
    let k = 0;
    const loc = {};
    for (let tick = 0; tick < 60 * 40; tick++) {
        const here = v.position;
        for (let q = k; q < Math.min(way.length, k + 60); q++) if (Math.hypot(way[q].x - here.x, way[q].z - here.z) < Math.hypot(way[k].x - here.x, way[k].z - here.z)) k = q;
        if (way[k].m > portalM + 60) break;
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
        const target = Math.min(speed, 0.8 * Math.sqrt(G * capTan / Math.max(bend, 1e-3)));
        v.update(DT, Math.max(-1, Math.min(1, (v.leanAngle - lean) * 8)), v.speed < target ? 1 : 0, v.speed > target + 0.5 ? 1 : 0, 0);
        env.ground.locate(v.position.x, v.position.z, null, loc);
        loc.x = v.position.x;
        loc.z = v.position.z;
        if (env.ground.zoneAt(loc, loc.width / 2).kind === 'wall') out.walls++;
        if (v.crashed) {
            out.crash = { cause: v.crashCause, m: Math.round(way[k].m), x: v.position.x, z: v.position.z, lat: loc.lateral, way: way.slice(Math.max(0, k - 3), k + 4).map(w => [Math.round(w.x * 10) / 10, Math.round(w.z * 10) / 10, Math.round(w.m)]) };
            break;
        }
    }
    out.reachedM = Math.round(way[k].m);
    out.onSide = env.ground.sideRoadY(v.position.x, v.position.z) !== null;
    return out;
}

describe('the forts\' track is entered from the ride at j39', () => {
    test.each([5, 10])('at %i m/s: no crash, no wall, and on the track 60 m past the underpass', async speed => {
        const out = await ride(speed);
        expect(out.crash).toBeNull();
        expect(out.walls).toBe(0);
        expect(out.reachedM).toBeGreaterThan(portalM + 55);
        expect(out.onSide).toBe(true);
    }, 300000);

    test('the gallery\'s rock is still a wall on the mouth\'s side away from it, and the side tube has its walls', () => {
        const zone = (s, lat) => {
            const p = env.route.sample(s, {});
            const loc = env.ground.locate(p.x + Math.cos(p.heading) * lat, p.z - Math.sin(p.heading) * lat, null, {});
            loc.x = p.x + Math.cos(p.heading) * lat;
            loc.z = p.z - Math.sin(p.heading) * lat;
            return env.ground.zoneAt(loc, loc.width / 2).kind;
        };
        const first = env.graph.samples(edgeId);
        const side = Math.sign(env.ground.locate(first.x[3], first.z[3], null, {}).lateral);
        // (30 m either way along the gallery, 8 m out on the mouth's side: the rock)
        for (const ds of [-30, -15, 25]) expect(zone(pass.sIn + ds, side * 8)).toBe('wall');
        // (and the other side's open arches as they were)
        expect(zone(pass.sIn, -side * 6.5)).not.toBe('road');
        // (in the mouth itself, on the side road's line: the road)
        const p = env.route.sample(pass.sIn, {});
        const dx = first.x[2] - p.x, dz = first.z[2] - p.z;
        const lat = dx * Math.cos(p.heading) - dz * Math.sin(p.heading);
        expect(Math.abs(lat)).toBeGreaterThan(p.width / 2 + 1);
        const loc = env.ground.locate(first.x[2], first.z[2], null, {});
        loc.x = first.x[2];
        loc.z = first.z[2];
        expect(env.ground.zoneAt(loc, loc.width / 2).kind).toBe('road');
        // (3 m off the underpass's centre line, past its walkway: its wall)
        const h = first.heading[4];
        const wx = first.x[4] + Math.cos(h) * 3.4, wz = first.z[4] - Math.sin(h) * 3.4;
        const wl = env.ground.locate(wx, wz, null, {});
        wl.x = wx;
        wl.z = wz;
        expect(env.ground.zoneAt(wl, wl.width / 2).kind).toBe('wall');
    });
});
