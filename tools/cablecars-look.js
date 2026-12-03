// A world-look script (tools/terrain-check.mjs world-look --script tools/cablecars-look.js): pictures of the cable cars
// of the stage's folder (js/world/cablecars.js). For each line within `reach` of the stage's ride: from the ride where it
// passes nearest (a rider's eye, the near chase's height), a close view of its nearest pylon's head, its valley
// station from in front, its nearest cabin from beside the rope, and from the ride 1.5 to 4 km off where the stage has
// such a place in sight. `window.cableLook` may set {ids: [...]} the lines, {reach} metres (1600), {time} the seconds
// into the motion (45), {poses: ['ride', ...]} the poses to take, {chase: [s, ...]} chase views at those s too.
const opts = window.cableLook || {};
const env = game.environment, route = env.route;
const pictures = {}, said = { lines: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
for (let i = 0; i < 100 && !game.cableCars; i++) await new Promise(r => setTimeout(r, 100));
const cars = game.cableCars;
if (!cars) return { said: { error: 'no cable cars in this folder (manifest.cableCars)' }, pictures };
const look = (from, to) => ({
    bearing: Math.atan2(to[0] - from[0], -(to[2] - from[2])) * 180 / Math.PI,
    pitch: Math.atan2(to[1] - from[1], Math.hypot(to[0] - from[0], to[2] - from[2])) * 180 / Math.PI
});
const ground = (x, z, fallback) => { const g = env.ground.groundY(x, z, null); return g === null || g === undefined || !Number.isFinite(g) ? fallback : g; };
// (the lowest height 2 m or more over the land at (x, z) from which the land hides none of the line to `to`)
const clearFrom = (x, z, to, lift0 = 2) => {
    const y0 = ground(x, z, to[1]) + lift0;
    for (let lift = 0; lift < 80; lift += 2) {
        let open = true;
        for (let k = 1; k < 40 && open; k++) {
            const f = k / 40, px = x + (to[0] - x) * f, pz = z + (to[2] - z) * f, py = y0 + lift + (to[1] - y0 - lift) * f;
            if (ground(px, pz, -Infinity) > py + 0.3) open = false;
        }
        if (open) return y0 + lift;
    }
    return y0 + 80;
};
const time = Number.isFinite(opts.time) ? opts.time : 45;
const shoot = async (name, pose) => {
    await twistyDev.viewPose(pose);
    cars.time = time;
    cars.nearAt = -Infinity;
    cars.update(0, game.camera, game.graphics.renderer.domElement.height);
    for (let i = 0; i < 20; i++) twistyDev.step(1);
    env.streamer.pump(Infinity);
    await twistyDev.viewPose(pose);
    cars.time = time;
    cars.update(0, game.camera, game.graphics.renderer.domElement.height);
    game.graphics.render(game.scene, game.camera);
    grab(name);
};
const want = opts.poses || ['ride', 'pylon', 'station', 'cabin', 'far'];
const nearestRide = (x, z, from = env.stage ? env.stage.from : 0, to = env.stage ? env.stage.to : route.length) => {
    let best = null;
    for (let s = from; s <= to; s += 10) {
        const p = route.sample(s, {});
        const d = Math.hypot(p.x - x, p.z - z);
        if (!best || d < best.d) best = { s, d, p };
    }
    return best;
};
for (const line of cars.lines) {
    if (opts.ids && !opts.ids.includes(line.id)) continue;
    const pts = line.points;
    const mid = pts[Math.floor(pts.length / 2)];
    let near = null;
    for (const p of pts) { const r = nearestRide(p.x, p.z); if (r && (!near || r.d < near.r.d)) near = { p, r }; }
    if (!near || near.r.d > (opts.reach || 1600)) continue;
    const item = { id: line.id, kind: line.kind, d: Math.round(near.r.d), s: near.r.s, points: pts.length, cabins: line.cabins.length };
    const target = near.p.station ? [near.p.x, near.p.floor + 6, near.p.z] : [near.p.x, near.p.y - 6, near.p.z];
    if (want.includes('ride')) {
        const from = [near.r.p.x, near.r.p.y + 3.5, near.r.p.z];
        await shoot(`${line.id}-ride`, { x: from[0], y: from[1], z: from[2], ...look(from, target), vfov: 55 });
    }
    const pylon = pts.filter(p => !p.station).sort((a, b) => Math.hypot(a.x - near.r.p.x, a.z - near.r.p.z) - Math.hypot(b.x - near.r.p.x, b.z - near.r.p.z))[0];
    if (pylon && want.includes('pylon')) {
        const c = Math.cos(pylon.heading), s = Math.sin(pylon.heading);
        const x = pylon.x + c * 30 - s * 18, z = pylon.z - s * 30 - c * 18, to = [pylon.x, pylon.y - 4, pylon.z];
        const y = Math.max(clearFrom(x, z, to, 3), pylon.y - 18);
        await shoot(`${line.id}-pylon`, { x, y, z, ...look([x, y, z], to), vfov: 50 });
    }
    const valley = pts.find(p => p.station === 'valley') || pts[0];
    if (want.includes('station')) {
        const k = pts.indexOf(valley), next = pts[k === 0 ? 1 : k - 1];
        const dx = next.x - valley.x, dz = next.z - valley.z, l = Math.hypot(dx, dz) || 1;
        const out = Math.max(35, valley.box.d * 1.5);
        const x = valley.box.x + (dx / l) * out + (dz / l) * 14, z = valley.box.z + (dz / l) * out - (dx / l) * 14;
        const to = [valley.box.x, valley.floor + 4, valley.box.z];
        const y = clearFrom(x, z, to, 3);
        await shoot(`${line.id}-station`, { x, y, z, ...look([x, y, z], to), vfov: 55 });
    }
    if (want.includes('cabin') && line.cabins.length) {
        const at = cars.cabinsAt(line, time).map(c => ({ ...c, d: Math.hypot(c.x - near.r.p.x, c.z - near.r.p.z) })).sort((a, b) => a.d - b.d)[0];
        const x = at.x - at.dz * 22 - at.dx * 10, z = at.z + at.dx * 22 - at.dz * 10, to = [at.x, at.y - line.K.hang * 0.6, at.z];
        const y = Math.max(clearFrom(x, z, to, 2), at.y - line.K.hang - 2);
        await shoot(`${line.id}-cabin`, { x, y, z, ...look([x, y, z], to), vfov: 40 });
        item.cabinAt = [Math.round(at.x), Math.round(at.y), Math.round(at.z)];
    }
    if (want.includes('far')) {
        let far = null;
        for (let s = env.stage ? env.stage.from : 0; s <= (env.stage ? env.stage.to : route.length); s += 50) {
            const p = route.sample(s, {});
            const d = Math.hypot(p.x - mid.x, p.z - mid.z);
            if (d < 1500 || d > 4000) continue;
            const eye = [p.x, p.y + 3, p.z];
            let open = true;
            for (let k = 1; k < 60 && open; k++) { const f = k / 60; if (ground(eye[0] + (mid.x - eye[0]) * f, eye[2] + (mid.z - eye[2]) * f, -Infinity) > eye[1] + (mid.y - eye[1]) * f) open = false; }
            if (open && (!far || d < far.d)) far = { d, eye };
        }
        if (far) {
            await shoot(`${line.id}-far`, { x: far.eye[0], y: far.eye[1], z: far.eye[2], ...look(far.eye, [mid.x, mid.y - 10, mid.z]), vfov: 40 });
            item.far = Math.round(far.d);
        }
    }
    said.lines.push(item);
}
for (const s of opts.chase || []) {
    const p = route.sample(s, {});
    const line = cars.lines.map(l => ({ l, d: Math.min(...l.points.map(q => Math.hypot(q.x - p.x, q.z - p.z))) })).sort((a, b) => a.d - b.d)[0];
    const q = line.l.points.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const from = [p.x - Math.sin(p.heading) * 7, p.y + 3, p.z - Math.cos(p.heading) * 7];
    await shoot(`chase-s${Math.round(s)}`, { x: from[0], y: from[1], z: from[2], ...look(from, [q.x, q.y, q.z]), vfov: 60 });
}
said.mesh = cars.mesh ? { vertices: cars.mesh.geometry.attributes.position.count, triangles: cars.mesh.geometry.attributes.position.count / 3 } : null;
said.lineCount = cars.lines.length;
return { said, pictures };
