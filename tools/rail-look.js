// A world-look script (tools/terrain-check.mjs world-look --script tools/rail-look.js): pictures of the railways
// (js/world/rail.js, railmesh.js, railtrains.js) for the critic rounds. Near the ride: the track beside it (a rack's
// where there is one), a tunnel's portal, a bridge, each station (along its platform and from across the track) and a
// train at speed passing a camera beside the line; and the chase camera on the ride where the line is nearest it.
// `window.railLook` may set {only: ['track', 'portal', 'bridge', 'station', 'train', 'chase'], reach: 900}
const opts = window.railLook || {};
const env = game.environment, route = env.route, world = env.rail;
const pictures = {}, said = { shots: [] };
if (!world) return { said: { error: 'no railways in this world' } };
const rail = world.rail, F = WorldRail.FLAG;
const want = kind => !opts.only || opts.only.includes(kind);
const reach = opts.reach || 900;
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
const from = env.startS + 30, to = env.endS - 30;
// The ride's metres nearest a point, and how far it is
const onRide = (x, z) => { const s = route.project(x, z, null).s; const p = route.sample(s, {}); return { s, d: Math.hypot(p.x - x, p.z - z) }; };
// A picture from (x, z) at eyeHeight over the ground, looking at (tx, ty, tz), after the railways round it are made
const look = async (name, x, z, eye, tx, ty, tz, vfov = 50) => {
    const bearing = Math.atan2(tx - x, -(tz - z)) * 180 / Math.PI;
    await twistyDev.viewPose({ x, z, eyeHeight: eye, bearing, pitch: 0, vfov });
    const y = game.camera.position.y;
    const pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z)) * 180 / Math.PI;
    game.camera.rotation.set(pitch * Math.PI / 180, -bearing * Math.PI / 180, 0);
    game.camera.updateMatrixWorld(true);
    world.settle({ x, z });
    world.trains.update(world.clock, x, z);
    for (let k = 0; k < 3; k++) game.graphics.render(game.scene, game.camera);
    grab(name);
    said.shots.push({ name, x: Math.round(x), z: Math.round(z), s: Math.round(onRide(x, z).s) });
};
// The samples of every piece nearest the ride, by kind, within `reach`
const best = {};
for (const pc of rail.pieces) {
    for (let i = 2; i + 2 < pc.n; i += 2) {
        const r = onRide(pc.x[i], pc.z[i]);
        if (!(r.s > from && r.s < to) || r.d > reach) continue;
        const f = pc.f[i];
        const kinds = [];
        if (!(f & (F.tunnel | F.bridge | F.gallery | F.crossing))) kinds.push(f & F.rack ? 'rack' : 'track');
        if (f & F.bridge) kinds.push('bridge');
        if ((f & F.tunnel) !== (pc.f[i - 1] & F.tunnel) || (f & F.tunnel) !== (pc.f[i + 1] & F.tunnel)) kinds.push('portal');
        for (const k of kinds) if (!best[k] || r.d < best[k].d) best[k] = { pc, i, d: r.d };
    }
}
// A view from the side of a sample, `side` metres off the track, looking along it toward `ahead` metres on
const beside = async (name, at, side, ahead, eye = 1.7, vfov = 50) => {
    const fr = RailMesh.frame(at.pc, at.i);
    const x = fr.x + fr.rx * side, z = fr.z + fr.rz * side;
    const fx = Math.sin(fr.heading), fz = Math.cos(fr.heading);
    await look(name, x, z, eye, fr.x + fx * ahead, fr.y + 1.2, fr.z + fz * ahead, vfov);
};
if (want('track')) {
    const t = best.rack || best.track;
    if (t) { await beside(best.rack ? 'track-rack' : 'track', t, 6.5, 40); await beside(`${best.rack ? 'track-rack' : 'track'}-wide`, t, 28, 90, 6); }
}
if (want('portal') && best.portal) {
    const { pc, i } = best.portal;
    const into = pc.f[i] & F.tunnel ? 1 : -1;
    const fr = RailMesh.frame(pc, i), fx = Math.sin(fr.heading) * into, fz = Math.cos(fr.heading) * into;
    await look('portal', fr.x - fx * 40 + fr.rx * 8, fr.z - fz * 40 + fr.rz * 8, 2, fr.x, fr.y + 3, fr.z);
}
if (want('bridge') && best.bridge) await beside('bridge', best.bridge, 45, 0, 4, 55);
if (want('station')) {
    for (const st of rail.stations) {
        if (onRide(st.x, st.z).d > reach * 1.5) continue;
        const pc = rail.byId.get(st.piece), side = -st.side;
        const a = WorldRail.pointAt(pc, st.platform.s0 + 6), b = WorldRail.pointAt(pc, (st.platform.s0 + st.platform.s1) / 2);
        const fa = RailMesh.frame(pc, a.i, Math.max(0, Math.min(1, a.t)));
        const u = side * (st.platform.edge + st.platform.width * 0.5);
        const name = `station-${st.name.replace(/[^A-Za-z0-9]+/g, '_')}-${st.gauge}`;
        await look(`${name}-platform`, fa.x + fa.rx * u, fa.z + fa.rz * u, 1.7 + st.platform.top, b.x, b.y + 2, b.z, 55);
        const fb = RailMesh.frame(pc, b.i, Math.max(0, Math.min(1, b.t)));
        await look(`${name}-across`, fb.x - fb.rx * side * 26, fb.z - fb.rz * side * 26, 2.5, b.x + fb.rx * u * 2, b.y + 3, b.z + fb.rz * u * 2, 55);
    }
}
if (want('train')) {
    // the route whose line passes nearest the ride: a train's head 70 m short of the point, at speed, a camera 14 m beside
    let pick = null;
    for (const r of rail.routes) {
        for (let k = 0; k < r.path.n; k += 4) {
            if (r.path.f[k] & (F.tunnel | F.bridge)) continue;
            const o = onRide(r.path.x[k], r.path.z[k]);
            if (!(o.s > from && o.s < to)) continue;
            if (!pick || o.d < pick.d) pick = { r, k, d: o.d };
        }
    }
    if (pick) {
        const { r, k } = pick;
        const s = r.path.s[k];
        for (const dir of [1, -1]) {
            const along = dir === 1 ? s : r.path.length - s;
            if (world.timeAt(r.id, dir, along + 10) === null) continue;
            const p = WorldRail.pathAt(r.path, along, dir);
            const rx = Math.cos(p.heading), rz = -Math.sin(p.heading), fx = Math.sin(p.heading), fz = Math.cos(p.heading);
            const ahead = WorldRail.pathAt(r.path, Math.max(0, along - 20), dir);
            await look(`train-${r.gauge}-${dir > 0 ? 'up' : 'down'}`, p.x + rx * 14 + fx * 30, p.z + rz * 14 + fz * 30, 1.7, ahead.x, ahead.y + 2, ahead.z, 55);
            said.shots[said.shots.length - 1].trains = world.trains.drawn;
            break;
        }
    }
}
if (want('chase')) {
    const t = best.rack || best.track || best.portal;
    if (t) {
        const s = onRide(t.pc.x[t.i], t.pc.z[t.i]).s;
        twistyDev.unfreeze && twistyDev.unfreeze();
        game.setCameraView('far');
        await placeAt(Math.max(from, s - 40));
        game.worldCamera.reset(game.vehicle.yawAngle);
        env.rail.settle(game.vehicle.position);
        twistyDev.step(30, { render: false });
        twistyDev.step(1, { render: true });
        grab('chase-far');
        said.shots.push({ name: 'chase-far', s: Math.round(s) });
    }
}
said.triangles = world.triangles;
said.trains = world.trains.drawn;
return { said, pictures };
