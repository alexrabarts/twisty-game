// A world-look script (tools/terrain-check.mjs world-look --world andermatt-goeschenen --gpu --script
// tools/track-restart-look.js --out <dir>): a crash on leg 3's hidden track and the restart after it, in each chase
// view (.agent/system/world.md, "The track to the forts", a crash on the track). The bike is put on the way into the
// track (as tools/track-camera-look.js lays it) up to `crashM` metres along it, with Game.updateTrack and
// Game.updateCamera each frame; then it falls (Vehicle.worldCrash, a lowside at `speed`) and the game's own frames
// play the fall and the restart. Pictures: before the crash, during the fall, and 1, 30 and 120 frames after the
// restart; `said` holds where the restart put the bike. `window.trackRestartLook` may set {modes, speed, crashM}
const opts = window.trackRestartLook || {};
const modes = opts.modes || ['near', 'far'];
const speed = opts.speed || 8;
const pictures = {}, said = { modes: {} };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
twistyDev.freeze();
const env = game.environment, route = env.route;
const junction = env.graph.junctions.find(j => j.id === 'j39');
if (!junction) return { error: 'no junction j39: not leg 3' };
const pass = junction.passes[0];
const edgeId = junction.incident.map(i => i.edgeId).find(id => !env.graph.rideEdgeIds.has(id));
const p0 = route.sample(pass.sIn, {});
await placeAt(pass.sIn - 40);
const first = env.graph.samples(edgeId);
const side = Math.sign(env.ground.locate(first.x[3], first.z[3], null, {}).lateral);
const R = 12, off = -4, way = [];
for (let a = -60; a < -R - 2; a += 2) {
    const q = route.sample(pass.sIn + a, {});
    way.push({ x: q.x + Math.cos(q.heading) * side * off, z: q.z - Math.sin(q.heading) * side * off, m: a });
}
const nx = Math.cos(p0.heading) * side, nz = -Math.sin(p0.heading) * side, fx = Math.sin(p0.heading), fz = Math.cos(p0.heading);
for (let k = 0; k <= 12; k++) {
    const t = (k / 12) * Math.PI / 2, al = -R + R * Math.sin(t), lat = off + R * (1 - Math.cos(t));
    way.push({ x: p0.x + fx * al + nx * lat, z: p0.z + fz * al + nz * lat, m: -R + t * R });
}
let m = way[way.length - 1].m, node = junction.node, edge = env.graph.edge(edgeId);
for (let hop = 0; hop < 3 && edge; hop++) {
    const e = env.graph.samples(edge.id), forward = edge.a === node;
    for (let j = 1; j < edge.count; j++) {
        const i = forward ? j : edge.count - 1 - j, last = way[way.length - 1];
        if (hop === 0 && Math.abs(env.ground.locate(e.x[i], e.z[i], null, {}).lateral) <= off + R) continue;
        m += Math.hypot(e.x[i] - last.x, e.z[i] - last.z);
        way.push({ x: e.x[i], z: e.z[i], m });
    }
    node = forward ? edge.b : edge.a;
    edge = env.graph.edges.find(n => n.id !== edge.id && !env.graph.rideEdgeIds.has(n.id) && (n.a === node || n.b === node) && n.count > 30);
}
const crashM = Math.min(way[way.length - 1].m - 5, opts.crashM || 110);
const along = (d) => {
    let j = 0;
    while (j < way.length - 2 && way[j + 1].m < d) j++;
    const u = way[j], w = way[j + 1], s = Math.max(0, Math.min(1, (d - u.m) / Math.max(1e-6, w.m - u.m)));
    return [u.x + (w.x - u.x) * s, u.z + (w.z - u.z) * s];
};
const at = (d) => {
    const [x, z] = along(d), [x0, z0] = along(d - 3), [x1, z1] = along(d + 3);
    return { x, z, heading: Math.atan2(x1 - x0, z1 - z0) };
};
const grab = name => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.graphics.renderer.domElement.toDataURL('image/jpeg', 0.85);
};
const round = n => Math.round(n * 100) / 100;
for (const mode of modes) {
    game.setCameraView(mode);
    await placeAt(pass.sIn - 40);
    const v = game.vehicle;
    game.cameraIntroActive = false;
    v.fallingOffCliff = false;
    game.onTrack = false;
    game.trackPoses = [];
    let d = way[0].m, frame = 0;
    const start = at(d);
    game.worldCamera.reset(start.heading);
    while (d <= crashM) {
        const p = at(d);
        v.position.set(p.x, env.ground.groundY(p.x, p.z, null, false, {}), p.z);
        v.yawAngle = p.heading;
        v.leanAngle = 0;
        v.speed = speed;
        v.findNearestRoadSegment();
        v.syncWorldSurface();
        if (v.renderPosition) v.renderPosition.copy(v.position);
        if (v.renderYawAngle !== undefined) v.renderYawAngle = v.yawAngle;
        if (v.group) {
            v.group.position.copy(v.position);
            v.group.rotation.y = v.yawAngle;
        }
        if (frame % 30 === 0) {
            env.update(v.position, v.projection.s, null, Infinity);
            if (frame % 180 === 0) await env.streamer.settle(v.position, v.projection.s);
        }
        game.updateTrack();
        game.updateCamera(1 / 60);
        d += speed / 60;
        frame++;
    }
    await env.streamer.settle(v.position, v.projection.s);
    const before = { x: round(v.position.x), z: round(v.position.z), heading: round(v.yawAngle), onTrack: !!game.onTrack, poses: game.trackPoses.length };
    grab(`${mode}-1-before`);
    // The fall, played by the game's own frames, and the restart it ends in
    const penalty = game.penaltyMs;
    v.leanAngle = 0.6;
    v.worldCrash('Lost the front on the gravel', 'lowside', null);
    let restarted = -1;
    const after = [];
    for (let i = 0; i < 60 * 6 && (restarted < 0 || i - restarted <= 120); i++) {
        twistyDev.step(1);
        if (i === 20) grab(`${mode}-2-falling`);
        if (restarted < 0 && game.penaltyMs > penalty) {
            restarted = i;
            await env.streamer.settle(v.position, v.projection.s || 0);
        }
        if (restarted >= 0 && (opts.every ? (i - restarted) % opts.every === 0 : [1, 30, 120].includes(i - restarted))) {
            if ([1, 30, 120].includes(i - restarted)) grab(`${mode}-3-restart-${i - restarted}`);
            const near = route.project(v.position.x, v.position.z, null, {});
            after.push({
                frame: i - restarted, x: round(v.position.x), y: round(v.position.y), z: round(v.position.z), heading: round(v.yawAngle),
                surface: v.worldSurfaceKind, onTrack: !!game.onTrack, cameraOnTrack: !!game.worldCamera.onTrack, cameraYaw: round(game.worldCamera.yaw),
                ground: round(env.ground.groundY(v.position.x, v.position.z, null)), kind: env.ground.kindAt(v.position.x, v.position.z),
                fromRideM: round(near.distance), warning: env.guide.cause, crashed: v.crashed,
                camera: [game.camera.position.x, game.camera.position.y, game.camera.position.z].map(round), fraction: round(game.worldCamera.fraction),
                boom: round(game.worldCamera.springs.distance.x), height: round(game.worldCamera.springs.height.x), roof: game.worldCamera.roof === undefined ? null : round(game.worldCamera.roof), intro: !!game.cameraIntroActive
            });
        }
    }
    said.modes[mode] = { crashM: round(crashM), before, restartedAfterFrames: restarted, penaltyMs: game.penaltyMs - penalty, after };
}
return { pictures, ...said };
