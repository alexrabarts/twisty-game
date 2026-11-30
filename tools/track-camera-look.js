// A world-look script (tools/terrain-check.mjs world-look --world andermatt-goeschenen --gpu --script
// tools/track-camera-look.js --out <dir>): the chase camera riding from leg 3's gallery into the hidden track
// (.agent/system/world.md, "The track to the forts", the chase camera on the track). The bike is put on a way, not
// ridden: along the ride, across it on a quarter circle into the mouth (j39), through the underpass and up the lane
// (as tests/unit/world-track-mouth.test.js lays it), at `speed` m/s, with Game.updateCamera each frame. Pictures in
// each chase view at the moments in `at` (metres along the way: 0 is the mouth's junction), and each frame's camera
// state in `frames` (every 6th, and every one from `every[0]` to `every[1]` metres). `window.trackCameraLook` may set
// {modes, speed, at, end, every}
const opts = window.trackCameraLook || {};
const modes = opts.modes || ['near', 'far'];
const speed = opts.speed || 8;
const pictures = {}, said = { modes: {} };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
// (no live frame in between: the bike is only where this puts it)
twistyDev.freeze();
const env = game.environment, route = env.route, v = game.vehicle;
const junction = env.graph.junctions.find(j => j.id === 'j39');
if (!junction) return { error: 'no junction j39: not leg 3' };
const pass = junction.passes[0];
const edgeId = junction.incident.map(i => i.edgeId).find(id => !env.graph.rideEdgeIds.has(id));
const p0 = route.sample(pass.sIn, {});
await placeAt(pass.sIn - 40);
const first = env.graph.samples(edgeId);
const side = Math.sign(env.ground.locate(first.x[3], first.z[3], null, {}).lateral);

// The way: 4 m out on the far side of the ride, a quarter circle of R across it, the underpass and the lane on
const R = 12, off = -4, way = [];
for (let a = -80; a < -R - 2; a += 2) {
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
const end = Math.min(way[way.length - 1].m, opts.end || 160);
// The bike's place and heading `d` metres along the way, smoothed over 6 m so a heading has no step at a sample
const at = (d) => {
    let k = 0;
    while (k < way.length - 2 && way[k + 1].m < d) k++;
    const a = way[k], b = way[k + 1], t = Math.max(0, Math.min(1, (d - a.m) / Math.max(1e-6, b.m - a.m)));
    const back = (dd) => { let j = 0; while (j < way.length - 2 && way[j + 1].m < dd) j++; const u = way[j], w = way[j + 1], s = Math.max(0, Math.min(1, (dd - u.m) / Math.max(1e-6, w.m - u.m))); return [u.x + (w.x - u.x) * s, u.z + (w.z - u.z) * s]; };
    const [x0, z0] = back(d - 3), [x1, z1] = back(d + 3);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(x1 - x0, z1 - z0) };
};
const shots = opts.at || [-30, -6, 0, 6, 15, 30, 60, 100];
const grab = name => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.graphics.renderer.domElement.toDataURL('image/jpeg', 0.85);
};
for (const mode of modes) {
    game.setCameraView(mode);
    await placeAt(pass.sIn - 40);
    const rows = [];
    let d = way[0].m, next = 0, frame = 0, entered = null;
    const start = at(d);
    v.position.set(start.x, env.ground.groundY(start.x, start.z, null, false, {}), start.z);
    v.yawAngle = start.heading;
    v.findNearestRoadSegment();
    game.worldCamera.reset(start.heading);
    // (the page's opening camera move and a fall left from the page's start are not the chase camera)
    game.cameraIntroActive = false;
    v.fallingOffCliff = false;
    while (d <= end) {
        const p = at(d);
        v.position.set(p.x, env.ground.groundY(p.x, p.z, null, false, {}), p.z);
        v.yawAngle = p.heading;
        v.leanAngle = 0;
        v.speed = speed;
        v.findNearestRoadSegment();
        v.syncWorldSurface();
        // (the camera reads the bike's drawn place and yaw)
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
        game.updateCamera(1 / 60);
        const cam = game.worldCamera;
        if (cam.onTrack && entered === null) entered = Math.round(d * 10) / 10;
        if (frame % 6 === 0 || (opts.every && d >= opts.every[0] && d <= opts.every[1])) rows.push({ fraction: Math.round(cam.fraction * 1000) / 1000, walls: cam.walls ? cam.walls.count : 0, boom: Math.round(cam.springs.distance.x * 100) / 100, roof: cam.roof === undefined ? null : Math.round(cam.roof * 100) / 100, look: [cam.look.x, cam.look.y, cam.look.z].map(n => Math.round(n * 10) / 10), m: Math.round(d * 10) / 10, intro: !!game.cameraIntroActive, falling: !!v.fallingOffCliff, onTrack: !!cam.onTrack, surface: v.worldSurfaceKind, yaw: Math.round(cam.yaw * 1000) / 1000, bike: Math.round(p.heading * 1000) / 1000, camera: [game.camera.position.x, game.camera.position.y, game.camera.position.z].map(n => Math.round(n * 10) / 10) });
        while (next < shots.length && d >= shots[next]) {
            grab(`${mode}-${String(shots[next]).replace('-', 'm')}`);
            next++;
        }
        d += speed / 60;
        frame++;
    }
    said.modes[mode] = { entered, frames: rows };
}
return { pictures, ...said };
